/**
 * Dot-delimited AMQP topic routing keys and event types (ADR-003).
 */
export const DOMAIN_EVENT_TYPES = {
  USER_CREATED: "user.created",
  USER_ROLE_CHANGED: "user.role_changed",
  EVENT_ASSIGNMENT_CHANGED: "event.assignment_changed",
  WEDDING_EVENT_CREATED: "event.created",
  WEDDING_EVENT_STATUS_CHANGED: "event.status_changed",
  GUEST_CREATED: "guest.created",
  GUEST_UPDATED: "guest.updated",
  GUEST_ARCHIVED: "guest.archived",
  INVITATION_SENT: "invitation.sent",
  RSVP_SUBMITTED: "rsvp.submitted",
  GIFT_SUBMITTED: "gift.submitted",
  GIFT_VERIFIED: "gift.verified",
  GIFT_REJECTED: "gift.rejected",
  GIFT_CORRECTION_REQUESTED: "gift.correction_requested",
  GIFT_CORRECTION_APPROVED: "gift.correction_approved",
  COLLECTION_SESSION_CHANGED: "collection.session_changed",
  REPORT_GENERATED: "report.generated",
  EXPORT_DOWNLOADED: "report.export_downloaded",
  FILE_STATUS_CHANGED: "file.status_changed",
  AUDIT_ENTRY_RECORDED: "audit.entry_recorded",
} as const;

export type DomainEventType = (typeof DOMAIN_EVENT_TYPES)[keyof typeof DOMAIN_EVENT_TYPES];

export interface DomainEventEnvelope<TPayload = Record<string, unknown>> {
  readonly eventId: string;
  readonly eventType: DomainEventType;
  readonly schemaVersion: 1;
  readonly aggregateId: string;
  readonly aggregateVersion: number;
  readonly eventIdScope: string;
  readonly occurredAt: string;
  readonly correlationId: string;
  readonly payload: TPayload;
}

export interface GiftProjectionEventPayload {
  readonly giftId: string;
  readonly eventIdScope: string;
  readonly version: number;
  readonly status: "PENDING" | "VERIFIED" | "REJECTED" | "REQUIRES_CORRECTION";
  readonly type: "CASH" | "PHYSICAL" | "OTHER";
  readonly categoryId: string | null;
  readonly categoryNameSnapshot: string | null;
  readonly effectiveAmount: string | null;
  readonly currency: "KHR" | "USD" | null;
  readonly estimateAmount: string | null;
  readonly estimateCurrency: "KHR" | "USD" | null;
  readonly guestId: string;
  readonly collectorId: string;
  readonly collectedAt: string;
}
