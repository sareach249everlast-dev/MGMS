import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseEnv } from "node:util";
import { DOMAIN_EVENT_TYPES } from "../../packages/contracts/dist/index.js";
import {
  REDACTED_VALUE,
  buildAuditEventEnvelope,
  buildDomainEventEnvelope,
  createOutboxRecordInput,
  createSyntheticWgmsFixtures,
} from "../../packages/observability/dist/index.js";

function loadRuntimeUrl(serviceDir, envKey) {
  const settings = parseEnv(readFileSync(resolve(serviceDir, ".env.runtime.local"), "utf8"));
  const url = settings[envKey];
  assert.ok(url, `Missing ${envKey} in ${serviceDir}/.env.runtime.local`);
  return url;
}

const fixtures = createSyntheticWgmsFixtures();
const sampleGift = fixtures.gifts[0];
assert.ok(sampleGift);

const giftDir = resolve("apps/gift-service");
const reportDir = resolve("apps/reporting-service");
const auditDir = resolve("apps/audit-service");

const {
  default: { PrismaClient: GiftPrisma },
} = await import(pathToFileURL(resolve(giftDir, "generated/prisma/index.js")));
const {
  default: { PrismaClient: ReportPrisma },
} = await import(pathToFileURL(resolve(reportDir, "generated/prisma/index.js")));
const {
  default: { PrismaClient: AuditPrisma },
} = await import(pathToFileURL(resolve(auditDir, "generated/prisma/index.js")));

const giftClient = new GiftPrisma({
  datasourceUrl: loadRuntimeUrl(giftDir, "GIFT_DATABASE_URL"),
});
const reportClient = new ReportPrisma({
  datasourceUrl: loadRuntimeUrl(reportDir, "REPORTING_DATABASE_URL"),
});
const auditClient = new AuditPrisma({
  datasourceUrl: loadRuntimeUrl(auditDir, "AUDIT_DATABASE_URL"),
});

try {
  // 1. Outbox persistence & redaction in gift-service
  const giftEnvelope = buildDomainEventEnvelope({
    eventType: DOMAIN_EVENT_TYPES.GIFT_VERIFIED,
    aggregateId: sampleGift.id,
    aggregateVersion: sampleGift.version,
    eventIdScope: sampleGift.eventId,
    correlationId: `corr-s107-${randomUUID()}`,
    payload: {
      giftId: sampleGift.id,
      status: "VERIFIED",
      effectiveAmount: sampleGift.amount,
      currency: sampleGift.currency,
      password: "do-not-persist-secret",
      accessToken: "jwt.secret.token",
    },
  });

  const outboxInput = createOutboxRecordInput(giftEnvelope);
  const persistedOutbox = await giftClient.outboxEvent.create({
    data: {
      eventId: outboxInput.eventId,
      aggregateId: outboxInput.aggregateId,
      aggregateVersion: outboxInput.aggregateVersion,
      eventType: outboxInput.eventType,
      schemaVersion: outboxInput.schemaVersion,
      eventIdScope: outboxInput.eventIdScope,
      correlationId: outboxInput.correlationId,
      payloadJson: outboxInput.payloadJson,
      occurredAt: outboxInput.occurredAt,
      attemptCount: outboxInput.attemptCount,
      nextAttemptAt: outboxInput.nextAttemptAt,
    },
  });
  assert.equal(persistedOutbox.eventId, giftEnvelope.eventId);
  assert.equal(persistedOutbox.schemaVersion, 1);
  assert.equal(persistedOutbox.aggregateVersion, sampleGift.version);
  const outboxSerialized = JSON.stringify(persistedOutbox.payloadJson);
  assert.equal(outboxSerialized.includes("do-not-persist-secret"), false);
  assert.equal(outboxSerialized.includes("jwt.secret.token"), false);
  assert.ok(outboxSerialized.includes(REDACTED_VALUE));
  console.log(`PASS [Outbox persistence + redaction] eventId=${persistedOutbox.eventId}`);

  // 2. Inbox replay deduplication in reporting-service
  const firstDelivery = await reportClient.inboxEvent.createMany({
    data: [{ consumer: "reporting", eventId: giftEnvelope.eventId }],
    skipDuplicates: true,
  });
  const replayDelivery = await reportClient.inboxEvent.createMany({
    data: [{ consumer: "reporting", eventId: giftEnvelope.eventId }],
    skipDuplicates: true,
  });
  assert.equal(firstDelivery.count, 1);
  assert.equal(replayDelivery.count, 0);
  const inboxCount = await reportClient.inboxEvent.count({
    where: { consumer: "reporting", eventId: giftEnvelope.eventId },
  });
  assert.equal(inboxCount, 1);
  console.log("PASS [Inbox replay deduplication] duplicate delivery skipped cleanly");

  // 3. Redacted append-only AuditEntry persistence + replay dedupe + UPDATE/DELETE denial
  const auditEnvelope = buildAuditEventEnvelope({
    eventIdScope: sampleGift.eventId,
    correlationId: giftEnvelope.correlationId,
    actorId: fixtures.users[0]?.id ?? null,
    action: "gift.verified",
    resourceType: "Gift",
    resourceId: sampleGift.id,
    aggregateVersion: 1,
    changes: {
      status: "VERIFIED",
      authorization: "Bearer leaked-header",
      email: "private@example.test",
    },
  });

  const auditPayload = auditEnvelope.payload;

  const firstAudit = await auditClient.auditEntry.createMany({
    data: [
      {
        eventId: auditEnvelope.eventIdScope,
        actorId: auditPayload.actorId,
        action: auditPayload.action,
        resourceType: auditPayload.resourceType,
        resourceId: auditPayload.resourceId,
        safeChangeJson: auditPayload.safeChangeJson,
        correlationId: auditEnvelope.correlationId,
        sourceEventId: auditEnvelope.eventId,
        occurredAt: new Date(auditEnvelope.occurredAt),
      },
    ],
    skipDuplicates: true,
  });
  const replayAudit = await auditClient.auditEntry.createMany({
    data: [
      {
        eventId: auditEnvelope.eventIdScope,
        actorId: auditPayload.actorId,
        action: auditPayload.action,
        resourceType: auditPayload.resourceType,
        resourceId: auditPayload.resourceId,
        safeChangeJson: auditPayload.safeChangeJson,
        correlationId: auditEnvelope.correlationId,
        sourceEventId: auditEnvelope.eventId,
        occurredAt: new Date(auditEnvelope.occurredAt),
      },
    ],
    skipDuplicates: true,
  });
  assert.equal(firstAudit.count, 1);
  assert.equal(replayAudit.count, 0);

  const storedAudit = await auditClient.auditEntry.findUnique({
    where: { sourceEventId: auditEnvelope.eventId },
  });
  assert.ok(storedAudit);
  const auditSerialized = JSON.stringify(storedAudit.safeChangeJson);
  assert.equal(auditSerialized.includes("leaked-header"), false);
  assert.equal(auditSerialized.includes("private@example.test"), false);

  await assert.rejects(
    auditClient.$executeRaw`UPDATE "AuditEntry" SET action = 'tampered' WHERE "sourceEventId" = ${auditEnvelope.eventId}::uuid`,
    /permission denied/i,
  );
  await assert.rejects(
    auditClient.$executeRaw`DELETE FROM "AuditEntry" WHERE "sourceEventId" = ${auditEnvelope.eventId}::uuid`,
    /permission denied/i,
  );
  console.log("PASS [AuditEntry append-only + redaction + replay dedupe]");
} finally {
  await giftClient.$disconnect();
  await reportClient.$disconnect();
  await auditClient.$disconnect();
}
