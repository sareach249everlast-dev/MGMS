export const CONTRACT_VERSION = "v1" as const;
export const API_PREFIX = "/api/v1" as const;
export const EVENT_SCHEMA_VERSION = 1 as const;

export const CORRELATION_ID_HEADER = "x-correlation-id" as const;
export const IDEMPOTENCY_KEY_HEADER = "idempotency-key" as const;

export const CURRENCY_CODES = ["KHR", "USD"] as const;
export type CurrencyCode = (typeof CURRENCY_CODES)[number];

export interface CurrencyRule {
  readonly decimals: number;
  readonly maxAmount: string;
}

/**
 * Approved G0 currency precision and single-gift limits (WG-S0-07, D08).
 */
export const CURRENCY_POLICY: Readonly<Record<CurrencyCode, CurrencyRule>> = {
  KHR: { decimals: 0, maxAmount: "400000000" },
  USD: { decimals: 2, maxAmount: "100000.00" },
};

export const UPLOAD_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;
export type AllowedUploadMimeType = (typeof UPLOAD_ALLOWED_MIME_TYPES)[number];

/**
 * Approved G0 upload & export retention policy (WG-S0-07, D12).
 */
export const FILE_AND_RETENTION_POLICY = {
  maxUploadBytes: 10 * 1024 * 1024,
  allowedMimeTypes: UPLOAD_ALLOWED_MIME_TYPES,
  exportExpiryDays: 7,
  notificationLogRetentionDays: 90,
  financialAuditRetentionYears: 7,
  maxEmailRetries: 5,
} as const;

export const PAGINATION_DEFAULTS = {
  defaultLimit: 25,
  maxLimit: 100,
} as const;

export const DEFAULT_EVENT_TIMEZONE = "Asia/Phnom_Penh" as const;

export const GIFT_TYPES = ["CASH", "PHYSICAL", "OTHER"] as const;
export type GiftType = (typeof GIFT_TYPES)[number];

export const GIFT_STATUSES = ["PENDING", "VERIFIED", "REJECTED", "REQUIRES_CORRECTION"] as const;
export type GiftStatus = (typeof GIFT_STATUSES)[number];

export const GIFT_DECISIONS = ["VERIFY", "REJECT", "REQUEST_CORRECTION"] as const;
export type GiftDecisionAction = (typeof GIFT_DECISIONS)[number];

export const CORRECTION_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
export type CorrectionStatus = (typeof CORRECTION_STATUSES)[number];

export const EVENT_STATUSES = [
  "DRAFT",
  "UPCOMING",
  "ACTIVE",
  "COMPLETED",
  "ARCHIVED",
  "CANCELLED",
] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const COLLECTION_SESSION_STATUSES = ["DRAFT", "OPEN", "CLOSED"] as const;
export type CollectionSessionStatus = (typeof COLLECTION_SESSION_STATUSES)[number];

export const RSVP_STATUSES = ["PENDING", "ATTENDING", "NOT_ATTENDING", "MAYBE"] as const;
export type RsvpStatus = (typeof RSVP_STATUSES)[number];

export const REPORT_JOB_STATUSES = ["QUEUED", "RUNNING", "SUCCEEDED", "FAILED", "EXPIRED"] as const;
export type ReportJobStatus = (typeof REPORT_JOB_STATUSES)[number];

export const FILE_STATUSES = [
  "INTENT",
  "UPLOADED",
  "QUARANTINED",
  "READY",
  "DELETED",
  "EXPIRED",
] as const;
export type FileStatus = (typeof FILE_STATUSES)[number];

export const ROLE_NAMES = [
  "PLATFORM_ADMIN",
  "OWNER",
  "EVENT_ADMIN",
  "COLLECTOR",
  "VIEWER",
] as const;
export type RoleName = (typeof ROLE_NAMES)[number];
