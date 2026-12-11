import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const authRequire = createRequire(resolve(process.cwd(), "apps/auth-service/package.json"));
const { PrismaClient } = authRequire("./generated/prisma/index.js");
const argon2 = authRequire("argon2");

function readRuntimeUrl(serviceDir, key) {
  const lines = readFileSync(
    resolve(process.cwd(), serviceDir, ".env.runtime.local"),
    "utf8",
  ).split(/\r?\n/);
  const prefix = `${key}=`;
  const match = lines.find((line) => line.startsWith(prefix));
  if (!match) {
    throw new Error(`Missing ${key} in ${serviceDir}/.env.runtime.local`);
  }
  return match.slice(prefix.length).trim();
}

function hashToken(raw) {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

async function rotateAtomically(client, presentedHash, nextSessionId, nextHash, now) {
  return client.$transaction(async (tx) => {
    const existing = await tx.session.findUnique({ where: { refreshTokenHash: presentedHash } });
    if (!existing) return { status: "NOT_FOUND" };
    if (existing.revokedAt !== null) {
      await tx.session.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: now },
      });
      return { status: "REUSE_DETECTED", familyId: existing.familyId };
    }
    const marked = await tx.session.updateMany({
      where: { id: existing.id, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now },
    });
    if (marked.count !== 1) {
      await tx.session.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: now },
      });
      return { status: "REUSE_DETECTED", familyId: existing.familyId };
    }
    const created = await tx.session.create({
      data: {
        id: nextSessionId,
        userId: existing.userId,
        refreshTokenHash: nextHash,
        familyId: existing.familyId,
        generation: existing.generation + 1,
        rotatedFromId: existing.id,
        expiresAt: new Date(now.getTime() + 604_800 * 1000),
      },
    });
    return { status: "ROTATED", session: created };
  });
}

async function main() {
  const authUrl = readRuntimeUrl("apps/auth-service", "AUTH_DATABASE_URL");
  const authPrisma = new PrismaClient({ datasources: { db: { url: authUrl } } });

  const userId = randomUUID();
  const familyId = randomUUID();
  const gen1Id = randomUUID();
  const rawGen1 = randomBytes(48).toString("base64url");
  const hashGen1 = hashToken(rawGen1);
  const rawGen2A = randomBytes(48).toString("base64url");
  const rawGen2B = randomBytes(48).toString("base64url");

  try {
    const passwordHash = await argon2.hash("Session-Postgres-Password-2026!", {
      type: argon2.argon2id,
      memoryCost: 65_536,
      timeCost: 3,
      parallelism: 1,
    });
    await authPrisma.credential.create({
      data: {
        id: randomUUID(),
        userId,
        passwordHash,
        verifiedAt: new Date(),
      },
    });

    await authPrisma.session.create({
      data: {
        id: gen1Id,
        userId,
        refreshTokenHash: hashGen1,
        familyId,
        generation: 1,
        expiresAt: new Date(Date.now() + 604_800 * 1000),
      },
    });

    // Sequential rotation yields generation 2 linked to rotatedFromId = gen1Id.
    const rotated = await rotateAtomically(
      authPrisma,
      hashGen1,
      randomUUID(),
      hashToken(rawGen2A),
      new Date(),
    );
    assert.equal(rotated.status, "ROTATED");
    assert.equal(rotated.session.generation, 2);
    assert.equal(rotated.session.rotatedFromId, gen1Id);

    // Replaying generation-1 token revokes generation-2 across the entire family.
    const replay = await rotateAtomically(
      authPrisma,
      hashGen1,
      randomUUID(),
      hashToken(rawGen2B),
      new Date(),
    );
    assert.equal(replay.status, "REUSE_DETECTED");

    const gen2Row = await authPrisma.session.findUniqueOrThrow({
      where: { id: rotated.session.id },
    });
    assert.notEqual(gen2Row.revokedAt, null, "Reuse detection must revoke generation-2 session");

    await authPrisma.session.deleteMany({ where: { familyId } });
    await authPrisma.credential.deleteMany({ where: { userId } });

    console.log(
      "PASS [WG-S2-03 Session rotation + reuse family revocation PostgreSQL verification]",
    );
  } finally {
    await authPrisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
