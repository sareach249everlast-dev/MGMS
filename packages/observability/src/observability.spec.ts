import { DOMAIN_EVENT_TYPES } from "@wgms/contracts";
import {
  REDACTED_VALUE,
  buildAuditEventEnvelope,
  buildDomainEventEnvelope,
  computeOutboxBackoffMs,
  createOutboxRecordInput,
  createSyntheticWgmsFixtures,
  isNewerAggregateVersion,
  redactSensitiveData,
} from "./index.js";

describe("@wgms/observability", () => {
  it("redacts secrets, tokens, passwords, and optional PII recursively", () => {
    const input = {
      action: "user.login",
      password: "secret-password",
      nested: {
        accessToken: "jwt.value",
        refreshToken: "refresh.value",
        email: "guest@example.test",
      },
      safeField: "G-000001",
    };

    const secretRedacted = redactSensitiveData(input);
    expect(secretRedacted.password).toBe(REDACTED_VALUE);
    expect(secretRedacted.nested.accessToken).toBe(REDACTED_VALUE);
    expect(secretRedacted.nested.refreshToken).toBe(REDACTED_VALUE);
    expect(secretRedacted.nested.email).toBe("guest@example.test");
    expect(secretRedacted.safeField).toBe("G-000001");

    const telemetryRedacted = redactSensitiveData(input, { redactPii: true });
    expect(telemetryRedacted.nested.email).toBe(REDACTED_VALUE);
  });

  it("builds redacted audit and outbox envelopes with bounded backoff and version guard", () => {
    const auditEnvelope = buildAuditEventEnvelope({
      eventId: "11111111-1111-4111-8111-111111111111",
      eventIdScope: "00000000-0000-4000-8000-00000000e001",
      correlationId: "corr-audit-1",
      actorId: "00000000-0000-4000-8000-00000000a001",
      action: "gift.verified",
      resourceType: "Gift",
      resourceId: "00000000-0000-4000-8000-00000000f001",
      changes: {
        status: "VERIFIED",
        authorization: "Bearer raw-token",
        guestName: "Private Name",
      },
    });

    expect(auditEnvelope.eventType).toBe(DOMAIN_EVENT_TYPES.AUDIT_ENTRY_RECORDED);
    expect(auditEnvelope.schemaVersion).toBe(1);
    const serialized = JSON.stringify(auditEnvelope);
    expect(serialized).not.toContain("raw-token");
    expect(serialized).not.toContain("Private Name");

    const giftEnvelope = buildDomainEventEnvelope({
      eventType: DOMAIN_EVENT_TYPES.GIFT_VERIFIED,
      aggregateId: "00000000-0000-4000-8000-00000000f001",
      aggregateVersion: 2,
      eventIdScope: "00000000-0000-4000-8000-00000000e001",
      correlationId: "corr-gift-2",
      payload: {
        status: "VERIFIED",
        effectiveAmount: "160.00",
        currency: "USD",
      },
    });
    const outbox = createOutboxRecordInput(giftEnvelope);
    expect(outbox.eventId).toBe(giftEnvelope.eventId);
    expect(outbox.aggregateVersion).toBe(2);
    expect(outbox.attemptCount).toBe(0);

    expect(computeOutboxBackoffMs(1)).toBe(1000);
    expect(computeOutboxBackoffMs(3)).toBe(4000);
    expect(computeOutboxBackoffMs(10)).toBe(60000);

    expect(isNewerAggregateVersion(2, 1)).toBe(true);
    expect(isNewerAggregateVersion(1, 2)).toBe(false);
    expect(isNewerAggregateVersion(1, null)).toBe(true);
  });

  it("provides deterministic synthetic multi-event and multi-role fixtures", () => {
    const fx = createSyntheticWgmsFixtures();
    expect(fx.events).toHaveLength(2);
    expect(fx.users).toHaveLength(6);
    expect(fx.users.every((u) => u.email.endsWith("@example.test"))).toBe(true);
    const platformAdmin = fx.users.find((u) => u.role === "PLATFORM_ADMIN");
    expect(platformAdmin?.assignedEventIds).toEqual([]);
    const physical = fx.gifts.find((g) => g.type === "PHYSICAL");
    expect(physical?.estimateAmount).toBeNull();
  });
});
