export interface CursorPageMeta {
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface ApiSuccessEnvelope<TData, TMeta = Record<string, unknown>> {
  readonly data: TData;
  readonly meta?: TMeta;
  readonly correlationId: string;
}

export interface FieldError {
  readonly field: string;
  readonly code: string;
  readonly message: string;
}

export const API_ERROR_CODES = [
  "BAD_REQUEST",
  "VALIDATION_ERROR",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "VERSION_CONFLICT",
  "IDEMPOTENCY_CONFLICT",
  "RATE_LIMITED",
  "SERVICE_UNAVAILABLE",
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorDetail {
  readonly code: ApiErrorCode;
  readonly message: string;
  readonly fieldErrors: readonly FieldError[];
}

export interface ApiErrorEnvelope {
  readonly error: ApiErrorDetail;
  readonly correlationId: string;
}

export interface HealthResponse {
  readonly status: "ok" | "ready" | "not_ready";
  readonly service: string;
  readonly databaseConfigured?: boolean;
  readonly timestamp?: string;
}
