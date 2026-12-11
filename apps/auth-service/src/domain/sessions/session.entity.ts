import { createHash, randomBytes } from "node:crypto";

export interface SessionRecord {
  readonly id: string;
  readonly userId: string;
  readonly refreshTokenHash: string;
  readonly familyId: string;
  readonly generation: number;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  readonly rotatedFromId: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * Redacted session metadata safe for responses and owner session lists.
 * Never includes refreshTokenHash or raw tokens.
 */
export interface SafeSessionSummary {
  readonly id: string;
  readonly userId: string;
  readonly familyId: string;
  readonly generation: number;
  readonly expiresAt: string;
  readonly revokedAt: string | null;
  readonly rotatedFromId: string | null;
  readonly createdAt: string;
}

/**
 * Strict ADR-002 access JWT claims; excludes PII such as email, phone, and display name.
 */
export interface AccessTokenClaims {
  readonly sub: string;
  readonly iss: string;
  readonly aud: string;
  readonly exp: number;
  readonly iat: number;
  readonly jti: string;
  readonly sid: string;
  readonly authzVersion: number;
}

export interface IssuedSessionTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly tokenType: "Bearer";
  readonly expiresIn: number;
  readonly refreshExpiresIn: number;
  readonly sessionId: string;
}

export interface PublicJwk {
  readonly kty: "OKP";
  readonly crv: "Ed25519";
  readonly alg: "EdDSA";
  readonly use: "sig";
  readonly kid: string;
  readonly x: string;
}

export interface JwksDocument {
  readonly keys: readonly PublicJwk[];
}

export class InvalidCredentialsError extends Error {
  readonly code = "UNAUTHENTICATED";

  constructor() {
    super("Invalid credentials");
    this.name = "InvalidCredentialsError";
  }
}

export class InvalidAccessTokenError extends Error {
  readonly code = "UNAUTHENTICATED";

  constructor(message = "Authentication required") {
    super(message);
    this.name = "InvalidAccessTokenError";
  }
}

export class InvalidSessionError extends Error {
  readonly code = "UNAUTHENTICATED";

  constructor(message = "Session is invalid or revoked") {
    super(message);
    this.name = "InvalidSessionError";
  }
}

export class SessionExpiredError extends Error {
  readonly code = "UNAUTHENTICATED";

  constructor() {
    super("Session has expired");
    this.name = "SessionExpiredError";
  }
}

export class RefreshTokenReuseDetectedError extends Error {
  readonly code = "REFRESH_TOKEN_REUSE_DETECTED";

  constructor() {
    super("Session refresh rejected due to token reuse");
    this.name = "RefreshTokenReuseDetectedError";
  }
}

export class SessionAccessDeniedError extends Error {
  readonly code = "NOT_FOUND";

  constructor() {
    super("Session not found");
    this.name = "SessionAccessDeniedError";
  }
}

/**
 * Generates an unguessable 384-bit opaque refresh token.
 */
export function generateRawRefreshToken(): string {
  return randomBytes(48).toString("base64url");
}

/**
 * Computes the SHA-256 hex digest stored in Session.refreshTokenHash.
 */
export function hashRefreshToken(rawRefreshToken: string): string {
  return createHash("sha256").update(rawRefreshToken, "utf8").digest("hex");
}

export function toSafeSessionSummary(record: SessionRecord): SafeSessionSummary {
  return {
    id: record.id,
    userId: record.userId,
    familyId: record.familyId,
    generation: record.generation,
    expiresAt: record.expiresAt.toISOString(),
    revokedAt: record.revokedAt ? record.revokedAt.toISOString() : null,
    rotatedFromId: record.rotatedFromId,
    createdAt: record.createdAt.toISOString(),
  };
}
