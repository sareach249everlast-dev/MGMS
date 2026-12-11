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
  const ownerId = randomUUID();
  const collectorId = randomUUID();
  const eventId = randomUUID();
  const correlationId = randomUUID();

  try {
    // 1. Verify canonical seeded catalogue exists after migrations.
    const roles = await userPrisma.role.findMany({
      include: { permissions: { include: { permission: true } } },
    });
    const roleMap = new Map(roles.map((r) => [`${r.scope}:${r.name}`, r]));
    for (const key of [
      "PLATFORM:PLATFORM_ADMIN",
      "EVENT:OWNER",
      "EVENT:EVENT_ADMIN",
      "EVENT:COLLECTOR",
      "EVENT:VIEWER",
    ]) {
      assert.ok(roleMap.has(key), `Missing seeded system role ${key}`);
    }

    const platformAdminPerms = new Set(
      roleMap.get("PLATFORM:PLATFORM_ADMIN").permissions.map((p) => p.permission.code),
    );
    assert.equal(platformAdminPerms.has("roles.manage"), true);
    assert.equal(
      platformAdminPerms.has("gifts.submit"),
      false,
      "PLATFORM_ADMIN must exclude private event gift permissions (D03)",
    );

    const ownerRole = roleMap.get("EVENT:OWNER");
    const collectorRole = roleMap.get("EVENT:COLLECTOR");

    // 2. Create users and persist delegated assignment + outbox inside transaction.
    await userPrisma.user.createMany({
      data: [
        {
          id: ownerId,
          emailNormalized: `owner.${ownerId.slice(0, 8)}@example.test`,
          displayName: "Event Owner",
        },
        {
          id: collectorId,
          emailNormalized: `collector.${collectorId.slice(0, 8)}@example.test`,
          displayName: "Event Collector",
        },
      ],
    });

    const createdAssignment = await userPrisma.$transaction(async (tx) => {
      await tx.eventAssignment.create({
        data: {
          id: randomUUID(),
          eventId,
          userId: ownerId,
          roleId: ownerRole.id,
          status: "ACTIVE",
          version: 1,
        },
      });
      const assignment = await tx.eventAssignment.create({
        data: {
          id: randomUUID(),
          eventId,
          userId: collectorId,
          roleId: collectorRole.id,
          assignedById: ownerId,
          status: "ACTIVE",
          version: 1,
        },
      });
      await tx.user.update({
        where: { id: collectorId },
        data: { authzVersion: { increment: 1 } },
      });
      await tx.outboxEvent.create({
        data: {
          id: randomUUID(),
          eventId: randomUUID(),
          aggregateId: assignment.id,
          aggregateVersion: 1,
          eventType: "rbac.event_assignment_created",
          schemaVersion: 1,
          eventIdScope: eventId,
          correlationId,
          payloadJson: {
            assignmentId: assignment.id,
            eventIdScope: eventId,
            targetUserId: collectorId,
            roleId: collectorRole.id,
            roleName: collectorRole.name,
          },
          occurredAt: new Date(),
        },
      });
      return assignment;
    });

    const collectorUser = await userPrisma.user.findUniqueOrThrow({ where: { id: collectorId } });
    assert.equal(collectorUser.authzVersion, 2);

    // Enforce unique active (eventId, userId, roleId) constraint.
    let dupRejected = false;
    try {
      await userPrisma.eventAssignment.create({
        data: {
          id: randomUUID(),
          eventId,
          userId: collectorId,
          roleId: collectorRole.id,
        },
      });
    } catch (error) {
      if (error && typeof error === "object" && error.code === "P2002") {
        dupRejected = true;
      } else {
        throw error;
      }
    }
    assert.equal(dupRejected, true, "Duplicate (eventId, userId, roleId) must fail with P2002");

    // Clean up test rows.
    await userPrisma.outboxEvent.deleteMany({
      where: { aggregateId: createdAssignment.id },
    });
    await userPrisma.eventAssignment.deleteMany({ where: { eventId } });
    await userPrisma.user.deleteMany({ where: { id: { in: [ownerId, collectorId] } } });

    console.log("PASS [WG-S2-05 RBAC catalogue + delegation assignment PostgreSQL verification]");
  } finally {
    await userPrisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
