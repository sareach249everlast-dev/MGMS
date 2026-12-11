import { createHash, randomBytes } from "node:crypto";

export const ACTION_TOKEN_PURPOSES = [
  "EMAIL_VERIFICATION",
  "PASSWORD_RESET",
  "INVITE_ACTIVATION",
] as const;

export type ActionTokenPurpose = (typeof ACTION_TOKEN_PURPOSES)[number];

export interface ActionTokenRecord {
  readonly id: string;
  readonly userId: string;
  readonly purpose: ActionTokenPurpose;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly consumedAt: Date | null;
  readonly createdAt: Date;
}

export interface AccountIdentity {
  readonly userId: string;
  readonly emailNormalized: string;
  readonly isActive: boolean;
  readonly authzVersion?: number;
}

export class RegistrationDisabledError extends Error {
  readonly code = "FORBIDDEN";

  constructor() {
    super(
      "Public self-registration is disabled. Accounts must be provisioned by an authorized administrator.",
    );
    this.name = "RegistrationDisabledError";
  }
}

export class InvalidOrExpiredActionTokenError extends Error {
  readonly code = "BAD_REQUEST";

  constructor() {
    super("The verification or reset token is invalid or has expired");
    this.name = "InvalidOrExpiredActionTokenError";
  }
}

/**
 * Generates an unguessable 256-bit URL-safe single-use action token.
 */
export function generateRawActionToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Derives the non-reversible SHA-256 hex digest persisted in ActionToken.tokenHash.
 */
export function hashActionToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

/**
 * Normalizes email addresses consistently without leaking raw addresses in error paths.
 */
export function normalizeEmailAddress(email: string): string {
  return email.trim().toLowerCase();
}
