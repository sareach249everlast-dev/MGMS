import type { AccessTokenClaims, JwksDocument, SessionRecord } from "./session.entity.js";

export const SESSION_STORE_PORT = Symbol("SESSION_STORE_PORT");
export const ACCESS_TOKEN_ISSUER_PORT = Symbol("ACCESS_TOKEN_ISSUER_PORT");

export interface CreateSessionInput {
  readonly id: string;
  readonly userId: string;
  readonly refreshTokenHash: string;
  readonly familyId: string;
  readonly expiresAt: Date;
}

export interface RotateSessionInput {
  readonly presentedTokenHash: string;
  readonly nextSessionId: string;
  readonly nextRefreshTokenHash: string;
  readonly nextExpiresAt: Date;
  readonly now: Date;
}

export type RotateSessionOutcome =
  | { readonly status: "ROTATED"; readonly session: SessionRecord }
  | { readonly status: "NOT_FOUND" }
  | { readonly status: "EXPIRED" }
  | { readonly status: "DISABLED" }
  | { readonly status: "REUSE_DETECTED"; readonly familyId: string; readonly userId: string };

export interface SessionStorePort {
  createSession(input: CreateSessionInput): Promise<SessionRecord>;
  findById(sessionId: string): Promise<SessionRecord | null>;
  findByRefreshTokenHash(refreshTokenHash: string): Promise<SessionRecord | null>;
  listActiveByUserId(userId: string, now: Date): Promise<readonly SessionRecord[]>;
  rotateSessionAtomically(input: RotateSessionInput): Promise<RotateSessionOutcome>;
  revokeSessionFamily(familyId: string, now: Date): Promise<number>;
  revokeAllUserSessions(userId: string, now: Date): Promise<number>;
}

export interface SignAccessTokenInput {
  readonly sub: string;
  readonly sid: string;
  readonly authzVersion: number;
  readonly ttlSeconds: number;
  readonly now?: Date;
}

export interface AccessTokenIssuerPort {
  signAccessToken(input: SignAccessTokenInput): Promise<string>;
  verifyAccessToken(token: string, now?: Date): Promise<AccessTokenClaims>;
  getJwks(): Promise<JwksDocument>;
}
