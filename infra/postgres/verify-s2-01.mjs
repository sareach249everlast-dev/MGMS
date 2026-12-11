import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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

async function main() {
  const authUrl = readRuntimeUrl("apps/auth-service", "AUTH_DATABASE_URL");
  const authPrisma = new PrismaClient({ datasources: { db: { url: authUrl } } });
  const password = "WGMS-Real-Postgres-Password-2026!";
  const rotatedPassword = "WGMS-Real-Postgres-Rotated-2027!";
  const userId = randomUUID();
  const id = randomUUID();

  try {
    const hash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65_536,
      timeCost: 3,
      parallelism: 1,
    });
    assert.match(hash, /^\$argon2id\$v=19\$m=65536,t=3,p=1\$/);

    const created = await authPrisma.credential.create({
      data: { id, userId, passwordHash: hash, version: 1 },
    });
    assert.equal(created.userId, userId);
    assert.equal(created.version, 1);
    assert.notEqual(created.passwordHash, password);
    assert.equal(await argon2.verify(created.passwordHash, password), true);
    assert.equal(await argon2.verify(created.passwordHash, "Wrong-Password-2026!"), false);

    // Unique userId enforcement at database constraint level.
    let duplicateRejected = false;
    try {
      await authPrisma.credential.create({
        data: { id: randomUUID(), userId, passwordHash: hash, version: 1 },
      });
    } catch (error) {
      if (error && typeof error === "object" && error.code === "P2002") {
        duplicateRejected = true;
      } else {
        throw error;
      }
    }
    assert.equal(duplicateRejected, true, "Duplicate Credential.userId must fail with P2002");

    // Optimistic concurrency guard for password rotation.
    const staleUpdate = await authPrisma.credential.updateMany({
      where: { userId, version: 99 },
      data: { passwordHash: hash, version: { increment: 1 } },
    });
    assert.equal(staleUpdate.count, 0, "Stale version must not update Credential");

    const rotatedHash = await argon2.hash(rotatedPassword, {
      type: argon2.argon2id,
      memoryCost: 65_536,
      timeCost: 3,
      parallelism: 1,
    });
    const validUpdate = await authPrisma.credential.updateMany({
      where: { userId, version: 1 },
      data: { passwordHash: rotatedHash, version: { increment: 1 } },
    });
    assert.equal(validUpdate.count, 1);

    const afterRotate = await authPrisma.credential.findUniqueOrThrow({ where: { userId } });
    assert.equal(afterRotate.version, 2);
    assert.equal(await argon2.verify(afterRotate.passwordHash, rotatedPassword), true);
    assert.equal(await argon2.verify(afterRotate.passwordHash, password), false);

    // Clean up test row inside wgms_auth_db.
    await authPrisma.credential.delete({ where: { id } });

    console.log("PASS [WG-S2-01 Credential PostgreSQL + Argon2id verification]");
  } finally {
    await authPrisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
