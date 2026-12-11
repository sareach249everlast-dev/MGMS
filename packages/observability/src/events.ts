import { randomUUID } from "node:crypto";
import {
  DOMAIN_EVENT_TYPES,
  EVENT_SCHEMA_VERSION,
  type DomainEventEnvelope,
  type DomainEventType,
} from "@wgms/contracts";
import { redactSensitiveData } from "./redaction.js";

export interface AuditEventPayload {
  readonly actorId: string | null;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly safeChangeJson: Record<string, unknown>;
}

export interface BuildEnvelopeInput<TPayload> {
  readonly eventId?: string;
  readonly eventType: DomainEventType;
  readonly aggregateId: string;
  readonly aggregateVersion: number;
  readonly eventIdScope: string;
  readonly correlationId: string;
  readonly occurredAt?: string;
  readonly payload: TPayload;
  readonly redactPii?: boolean;
}

/**
 * Builds a versioned domain event envelope with recursive secret/token redaction.
 */
export function buildDomainEventEnvelope<TPayload extends Record<string, unknown>>(
  input: BuildEnvelopeInput<TPayload>,
): DomainEventEnvelope<TPayload> {
  return {
    eventId: input.eventId ?? randomUUID(),
    eventType: input.eventType,
    schemaVersion: EVENT_SCHEMA_VERSION,
    aggregateId: input.aggregateId,
    aggregateVersion: input.aggregateVersion,
    eventIdScope: input.eventIdScope,
    occurredAt: input.occurredAt ?? new Date().toISOString(),
    correlationId: input.correlationId,
    payload: redactSensitiveData(input.payload, { redactPii: input.redactPii ?? false }),
  };
}

/**
 * Builds a redacted append-oriented audit event envelope (Design §5.11 & §9).
 */
export function buildAuditEventEnvelope(input: {
  readonly eventId?: string;
  readonly eventIdScope: string;
  readonly correlationId: string;
  readonly occurredAt?: string;
  readonly actorId: string | null;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly aggregateVersion?: number;
  readonly changes: Record<string, unknown>;
}): DomainEventEnvelope<Record<string, unknown>> {
  const safeChanges = redactSensitiveData(input.changes, { redactPii: true });
  return buildDomainEventEnvelope({
    eventId: input.eventId,
    eventType: DOMAIN_EVENT_TYPES.AUDIT_ENTRY_RECORDED,
    aggregateId: input.resourceId,
    aggregateVersion: input.aggregateVersion ?? 1,
    eventIdScope: input.eventIdScope,
    correlationId: input.correlationId,
    occurredAt: input.occurredAt,
    payload: {
      actorId: input.actorId,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      safeChangeJson: safeChanges,
    },
  });
}

export interface OutboxRecordInput {
  readonly eventId: string;
  readonly aggregateId: string;
  readonly aggregateVersion: number;
  readonly eventType: string;
  readonly schemaVersion: number;
  readonly eventIdScope: string;
  readonly correlationId: string;
  readonly payloadJson: Record<string, unknown>;
  readonly occurredAt: Date;
  readonly attemptCount: number;
  readonly nextAttemptAt: Date;
}

export function createOutboxRecordInput(
  envelope: DomainEventEnvelope<Record<string, unknown>>,
  now: Date = new Date(),
): OutboxRecordInput {
  return {
    eventId: envelope.eventId,
    aggregateId: envelope.aggregateId,
    aggregateVersion: envelope.aggregateVersion,
    eventType: envelope.eventType,
    schemaVersion: envelope.schemaVersion,
    eventIdScope: envelope.eventIdScope,
    correlationId: envelope.correlationId,
    payloadJson: redactSensitiveData(envelope as unknown as Record<string, unknown>),
    occurredAt: new Date(envelope.occurredAt),
    attemptCount: 0,
    nextAttemptAt: now,
  };
}

export const OUTBOX_BACKOFF_BASE_MS = 1_000;
export const OUTBOX_BACKOFF_MAX_MS = 60_000;

/**
 * Bounded exponential backoff for outbox relay retries (ADR-003).
 */
export function computeOutboxBackoffMs(attemptCount: number): number {
  const normalizedAttempt = Math.max(1, Math.floor(attemptCount));
  const raw = OUTBOX_BACKOFF_BASE_MS * 2 ** (normalizedAttempt - 1);
  return Math.min(raw, OUTBOX_BACKOFF_MAX_MS);
}

/**
 * Guards against out-of-order stale projection updates.
 */
export function isNewerAggregateVersion(
  incomingVersion: number,
  currentVersion: number | null | undefined,
): boolean {
  if (currentVersion === null || currentVersion === undefined) return true;
  return incomingVersion > currentVersion;
}
