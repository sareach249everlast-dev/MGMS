import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const userRequire = createRequire(resolve(process.cwd(), "apps/user-service/package.json"));
const { PrismaClient } = userRequire("./generated/prisma/index.js");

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
  const userUrl = readRuntimeUrl("apps/user-service", "USER_DATABASE_URL");
  const userPrisma = new PrismaClient({ datasources: { db: { url: userUrl } } });
  const userId = randomUUID();
  const correlationId = randomUUID();
  const email = `wg.s2.04.${userId.slice(0, 8)}@example.test`;

  try {
    const created = await userPrisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          id: userId,
          emailNormalized: email,
          displayName: "Sophea Meas",
          phone: "+855 12 900 100",
          status: "ACTIVE",
          authzVersion: 1,
          version: 1,
          preferences: {
            create: {
              id: randomUUID(),
              locale: "en",
              theme: "system",
              timezone: "Asia/Phnom_Penh",
              version: 1,
            },
          },
        },
        include: { preferences: true },
      });
      await tx.outboxEvent.create({
        data: {
          id: randomUUID(),
          eventId: randomUUID(),
          aggregateId: user.id,
          aggregateVersion: 1,
          eventType: "user.created",
          schemaVersion: 1,
          eventIdScope: null,
          correlationId,
          payloadJson: { userId: user.id, status: user.status, authzVersion: 1, version: 1 },
          occurredAt: new Date(),
        },
      });
      return user;
    });
    assert.equal(created.preferences?.timezone, "Asia/Phnom_Penh");

    // Unique emailNormalized constraint enforcement.
    let duplicateRejected = false;
    try {
      await userPrisma.user.create({
        data: {
          id: randomUUID(),
          emailNormalized: email,
          displayName: "Duplicate Email User",
        },
      });
    } catch (error) {
      if (error && typeof error === "object" && error.code === "P2002") {
        duplicateRejected = true;
      } else {
        throw error;
      }
    }
    assert.equal(duplicateRejected, true, "Duplicate User.emailNormalized must fail with P2002");

    // Atomic deactivation bumps both version and authzVersion.
    const disabled = await userPrisma.user.updateMany({
      where: { id: userId, version: 1 },
      data: {
        status: "DISABLED",
        deactivatedAt: new Date(),
        deactivationReason: "Contract verification",
        authzVersion: { increment: 1 },
        version: { increment: 1 },
      },
    });
    assert.equal(disabled.count, 1);

    const afterDisable = await userPrisma.user.findUniqueOrThrow({ where: { id: userId } });
    assert.equal(afterDisable.status, "DISABLED");
    assert.equal(afterDisable.authzVersion, 2);
    assert.equal(afterDisable.version, 2);

    await userPrisma.outboxEvent.deleteMany({ where: { aggregateId: userId } });
    await userPrisma.user.delete({ where: { id: userId } });

    console.log("PASS [WG-S2-04 User + UserPreference + deactivation PostgreSQL verification]");
  } finally {
    await userPrisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
