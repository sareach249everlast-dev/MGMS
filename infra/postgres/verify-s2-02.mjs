import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const authRequire = createRequire(resolve(process.cwd(), "apps/auth-service/package.json"));
const { PrismaClient } = authRequire("./generated/prisma/index.js");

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

async function consumeAtomically(client, tokenHash, purpose, now) {
  return client.$transaction(async (tx) => {
    const existing = await tx.actionToken.findUnique({ where: { tokenHash } });
    if (
      !existing ||
      existing.purpose !== purpose ||
      existing.consumedAt !== null ||
      existing.expiresAt <= now
    ) {
      return null;
    }
    const updated = await tx.actionToken.updateMany({
      where: {
        id: existing.id,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      data: { consumedAt: now },
    });
    return updated.count === 1 ? existing : null;
  });
}

async function main() {
  const authUrl = readRuntimeUrl("apps/auth-service", "AUTH_DATABASE_URL");
  const authPrisma = new PrismaClient({ datasources: { db: { url: authUrl } } });

  const userId = randomUUID();
  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(rawToken);
  const expiredHash = hashToken(randomBytes(32).toString("base64url"));
  const createdIds = [];

  try {
    const now = new Date();
    const activeToken = await authPrisma.actionToken.create({
      data: {
        id: randomUUID(),
        userId,
        purpose: "PASSWORD_RESET",
        tokenHash,
        expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
      },
    });
    createdIds.push(activeToken.id);
    assert.notEqual(activeToken.tokenHash, rawToken);

    // Unique tokenHash enforcement at PostgreSQL constraint level.
    let duplicateRejected = false;
    try {
      await authPrisma.actionToken.create({
        data: {
          id: randomUUID(),
          userId,
          purpose: "PASSWORD_RESET",
          tokenHash,
          expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
        },
      });
    } catch (error) {
      if (error && typeof error === "object" && error.code === "P2002") {
        duplicateRejected = true;
      } else {
        throw error;
      }
    }
    assert.equal(duplicateRejected, true, "Duplicate ActionToken.tokenHash must fail with P2002");

    // Wrong purpose or expired token must not be consumable.
    const wrongPurpose = await consumeAtomically(
      authPrisma,
      tokenHash,
      "EMAIL_VERIFICATION",
      new Date(),
    );
    assert.equal(wrongPurpose, null, "Token must reject mismatched purpose");

    const expiredRecord = await authPrisma.actionToken.create({
      data: {
        id: randomUUID(),
        userId,
        purpose: "EMAIL_VERIFICATION",
        tokenHash: expiredHash,
        expiresAt: new Date(now.getTime() - 1000),
      },
    });
    createdIds.push(expiredRecord.id);

    const expiredAttempt = await consumeAtomically(
      authPrisma,
      expiredHash,
      "EMAIL_VERIFICATION",
      new Date(),
    );
    assert.equal(expiredAttempt, null, "Expired token must not be consumable");

    // Concurrent single-use consumption must allow exactly one winner.
    const [first, second] = await Promise.all([
      consumeAtomically(authPrisma, tokenHash, "PASSWORD_RESET", new Date()),
      consumeAtomically(authPrisma, tokenHash, "PASSWORD_RESET", new Date()),
    ]);
    const winners = [first, second].filter((result) => result !== null);
    assert.equal(winners.length, 1, "Single-use ActionToken must allow exactly one consumer");

    await authPrisma.actionToken.deleteMany({
      where: { id: { in: createdIds } },
    });

    console.log("PASS [WG-S2-02 ActionToken single-use + expiry PostgreSQL verification]");
  } finally {
    await authPrisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
