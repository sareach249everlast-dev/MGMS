export const AUTH_AUDIT_OUTBOX_PORT = Symbol("AUTH_AUDIT_OUTBOX_PORT");

export interface RecordAuthAuditEventInput {
  readonly eventType: string;
  readonly aggregateId: string;
  readonly aggregateVersion?: number;
  readonly actorId: string | null;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly correlationId: string;
  readonly changes: Record<string, unknown>;
  readonly occurredAt?: Date;
}

export interface AuthAuditOutboxPort {
  recordEvent(input: RecordAuthAuditEventInput): Promise<void>;
}
