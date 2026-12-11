export interface CredentialRecord {
  readonly id: string;
  readonly userId: string;
  readonly passwordHash: string;
  readonly verifiedAt: Date | null;
  readonly disabledAt: Date | null;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * Safe serialized projection of a Credential record; never exposes passwordHash or plaintext secrets.
 */
export interface SafeCredentialSummary {
  readonly id: string;
  readonly userId: string;
  readonly isVerified: boolean;
  readonly verifiedAt: string | null;
  readonly isDisabled: boolean;
  readonly disabledAt: string | null;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface LogSafeCredentialMetadata {
  readonly credentialId: string;
  readonly userId: string;
  readonly version: number;
  readonly isVerified: boolean;
  readonly isDisabled: boolean;
}

export type VerifyPasswordResult =
  | { readonly authenticated: true; readonly credential: SafeCredentialSummary }
  | {
      readonly authenticated: false;
      readonly reason: "INVALID_CREDENTIALS" | "CREDENTIAL_DISABLED";
    };

export class CredentialAlreadyExistsError extends Error {
  readonly code = "CONFLICT";

  constructor(userId: string) {
    super(`Credential already exists for user ${userId}`);
    this.name = "CredentialAlreadyExistsError";
  }
}

export class CredentialNotFoundError extends Error {
  readonly code = "NOT_FOUND";

  constructor(userId: string) {
    super(`Credential not found for user ${userId}`);
    this.name = "CredentialNotFoundError";
  }
}

export class CredentialVersionConflictError extends Error {
  readonly code = "VERSION_CONFLICT";

  constructor(userId: string) {
    super(`Credential version conflict for user ${userId}`);
    this.name = "CredentialVersionConflictError";
  }
}

export class CredentialDisabledError extends Error {
  readonly code = "FORBIDDEN";

  constructor(userId: string) {
    super(`Credential is disabled for user ${userId}`);
    this.name = "CredentialDisabledError";
  }
}

export class InvalidCurrentPasswordError extends Error {
  readonly code = "UNAUTHORIZED";

  constructor() {
    super("Current password verification failed");
    this.name = "InvalidCurrentPasswordError";
  }
}

/**
 * Converts an internal credential record into a hash-free response summary.
 */
export function toSafeCredentialSummary(record: CredentialRecord): SafeCredentialSummary {
  return {
    id: record.id,
    userId: record.userId,
    isVerified: record.verifiedAt !== null,
    verifiedAt: record.verifiedAt ? record.verifiedAt.toISOString() : null,
    isDisabled: record.disabledAt !== null,
    disabledAt: record.disabledAt ? record.disabledAt.toISOString() : null,
    version: record.version,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/**
 * Projects minimal non-sensitive fields safe for structured application logs.
 */
export function toLogSafeCredentialMetadata(record: CredentialRecord): LogSafeCredentialMetadata {
  return {
    credentialId: record.id,
    userId: record.userId,
    version: record.version,
    isVerified: record.verifiedAt !== null,
    isDisabled: record.disabledAt !== null,
  };
}
