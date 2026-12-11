import { Inject, Injectable, Logger } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { SERVICE_ENV_TOKEN, type ServiceEnv } from "../../config/env.js";
import {
  CREDENTIAL_STORE_PORT,
  type CredentialStorePort,
  PASSWORD_HASHER_PORT,
  type PasswordHasherPort,
} from "../../domain/credentials/credential-store.port.js";
import {
  ACCESS_TOKEN_ISSUER_PORT,
  type AccessTokenIssuerPort,
  SESSION_STORE_PORT,
  type SessionStorePort,
} from "../../domain/sessions/session-store.port.js";
import {
  type AccessTokenClaims,
  generateRawRefreshToken,
  hashRefreshToken,
  InvalidAccessTokenError,
  InvalidCredentialsError,
  InvalidSessionError,
  type IssuedSessionTokens,
  type JwksDocument,
  RefreshTokenReuseDetectedError,
  type SafeSessionSummary,
  SessionAccessDeniedError,
  SessionExpiredError,
  toSafeSessionSummary,
} from "../../domain/sessions/session.entity.js";
import {
  ACCOUNT_LOOKUP_PORT,
  type AccountLookupPort,
} from "../../domain/tokens/action-token-store.port.js";
import { normalizeEmailAddress } from "../../domain/tokens/action-token.entity.js";
import { CredentialService } from "../credentials/credential.service.js";

export interface LoginWithPasswordInput {
  readonly email: string;
  readonly password: string;
  readonly correlationId?: string;
}

export interface RefreshSessionInput {
  readonly refreshToken: string;
  readonly correlationId?: string;
}

export interface LogoutInput {
  readonly accessToken?: string;
  readonly refreshToken?: string;
  readonly correlationId?: string;
}

export interface AuthenticatedSessionContext {
  readonly claims: AccessTokenClaims;
  readonly session: SafeSessionSummary;
}

/**
 * Coordinates password authentication, EdDSA JWT issuance, atomic refresh rotation,
 * replay reuse detection, and active session revocation.
 */
@Injectable()
export class TokenSessionService {
  private readonly logger = new Logger(TokenSessionService.name);

  constructor(
    @Inject(SERVICE_ENV_TOKEN) private readonly env: ServiceEnv,
    @Inject(SESSION_STORE_PORT) private readonly sessionStore: SessionStorePort,
    @Inject(ACCESS_TOKEN_ISSUER_PORT) private readonly tokenIssuer: AccessTokenIssuerPort,
    @Inject(CREDENTIAL_STORE_PORT) private readonly credentialStore: CredentialStorePort,
    @Inject(PASSWORD_HASHER_PORT) private readonly hasher: PasswordHasherPort,
    @Inject(ACCOUNT_LOOKUP_PORT) private readonly accountLookup: AccountLookupPort,
    @Inject(CredentialService) private readonly credentialService: CredentialService,
  ) {}

  async getJwks(): Promise<JwksDocument> {
    return this.tokenIssuer.getJwks();
  }

  async loginWithPassword(input: LoginWithPasswordInput): Promise<IssuedSessionTokens> {
    const correlationId = input.correlationId ?? randomUUID();
    const emailNormalized = normalizeEmailAddress(input.email);
    const account = await this.accountLookup.findByEmailNormalized(emailNormalized);

    if (!account || !account.isActive) {
      await this.hasher.verifyTimingDummy(input.password);
      throw new InvalidCredentialsError();
    }

    const verification = await this.credentialService.verifyPassword({
      userId: account.userId,
      password: input.password,
    });
    if (!verification.authenticated || !verification.credential.isVerified) {
      throw new InvalidCredentialsError();
    }

    const now = new Date();
    const sessionId = randomUUID();
    const familyId = randomUUID();
    const rawRefreshToken = generateRawRefreshToken();
    const refreshExpiresAt = new Date(now.getTime() + this.env.REFRESH_TOKEN_TTL_SECONDS * 1000);

    await this.sessionStore.createSession({
      id: sessionId,
      userId: account.userId,
      refreshTokenHash: hashRefreshToken(rawRefreshToken),
      familyId,
      expiresAt: refreshExpiresAt,
    });

    const authzVersion = account.authzVersion ?? 1;
    const accessToken = await this.tokenIssuer.signAccessToken({
      sub: account.userId,
      sid: sessionId,
      authzVersion,
      ttlSeconds: this.env.ACCESS_TOKEN_TTL_SECONDS,
      now,
    });

    this.logger.log(
      `Issued session ${JSON.stringify({
        userId: account.userId,
        sessionId,
        familyId,
        generation: 1,
        correlationId,
      })}`,
    );

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      tokenType: "Bearer",
      expiresIn: this.env.ACCESS_TOKEN_TTL_SECONDS,
      refreshExpiresIn: this.env.REFRESH_TOKEN_TTL_SECONDS,
      sessionId,
    };
  }

  async refreshSession(input: RefreshSessionInput): Promise<IssuedSessionTokens> {
    const correlationId = input.correlationId ?? randomUUID();
    if (typeof input.refreshToken !== "string" || input.refreshToken.trim().length < 16) {
      throw new InvalidSessionError();
    }

    const now = new Date();
    const nextSessionId = randomUUID();
    const nextRawRefreshToken = generateRawRefreshToken();
    const nextExpiresAt = new Date(now.getTime() + this.env.REFRESH_TOKEN_TTL_SECONDS * 1000);

    const outcome = await this.sessionStore.rotateSessionAtomically({
      presentedTokenHash: hashRefreshToken(input.refreshToken),
      nextSessionId,
      nextRefreshTokenHash: hashRefreshToken(nextRawRefreshToken),
      nextExpiresAt,
      now,
    });

    if (outcome.status === "NOT_FOUND") {
      throw new InvalidSessionError();
    }
    if (outcome.status === "EXPIRED") {
      throw new SessionExpiredError();
    }
    if (outcome.status === "DISABLED") {
      throw new InvalidSessionError();
    }
    if (outcome.status === "REUSE_DETECTED") {
      this.logger.warn(
        `Refresh token reuse detected ${JSON.stringify({
          userId: outcome.userId,
          familyId: outcome.familyId,
          correlationId,
        })}`,
      );
      throw new RefreshTokenReuseDetectedError();
    }

    let authzVersion = 1;
    if (this.accountLookup.findByUserId) {
      const account = await this.accountLookup.findByUserId(outcome.session.userId);
      if (!account || !account.isActive) {
        await this.sessionStore.revokeSessionFamily(outcome.session.familyId, now);
        throw new InvalidSessionError();
      }
      authzVersion = account.authzVersion ?? 1;
    }

    const accessToken = await this.tokenIssuer.signAccessToken({
      sub: outcome.session.userId,
      sid: outcome.session.id,
      authzVersion,
      ttlSeconds: this.env.ACCESS_TOKEN_TTL_SECONDS,
      now,
    });

    this.logger.log(
      `Rotated session ${JSON.stringify({
        userId: outcome.session.userId,
        sessionId: outcome.session.id,
        familyId: outcome.session.familyId,
        generation: outcome.session.generation,
        correlationId,
      })}`,
    );

    return {
      accessToken,
      refreshToken: nextRawRefreshToken,
      tokenType: "Bearer",
      expiresIn: this.env.ACCESS_TOKEN_TTL_SECONDS,
      refreshExpiresIn: this.env.REFRESH_TOKEN_TTL_SECONDS,
      sessionId: outcome.session.id,
    };
  }

  async authenticateAccessToken(
    bearerToken: string,
    now: Date = new Date(),
  ): Promise<AuthenticatedSessionContext> {
    const claims = await this.tokenIssuer.verifyAccessToken(bearerToken, now);
    const session = await this.sessionStore.findById(claims.sid);

    if (!session || session.userId !== claims.sub || session.revokedAt !== null) {
      throw new InvalidSessionError();
    }
    if (session.expiresAt <= now) {
      throw new SessionExpiredError();
    }

    const credential = await this.credentialStore.findByUserId(claims.sub);
    if (!credential || credential.disabledAt !== null || credential.verifiedAt === null) {
      throw new InvalidSessionError();
    }

    if (this.accountLookup.findByUserId) {
      const account = await this.accountLookup.findByUserId(claims.sub);
      if (!account || !account.isActive || (account.authzVersion ?? 1) !== claims.authzVersion) {
        throw new InvalidAccessTokenError("Session authorization is no longer valid");
      }
    }

    return {
      claims,
      session: toSafeSessionSummary(session),
    };
  }

  async logout(input: LogoutInput): Promise<{ readonly revoked: true }> {
    const correlationId = input.correlationId ?? randomUUID();
    const now = new Date();
    let targetFamilyId: string | null = null;
    let targetUserId: string | null = null;

    if (input.accessToken) {
      const claims = await this.tokenIssuer.verifyAccessToken(input.accessToken, now);
      const session = await this.sessionStore.findById(claims.sid);
      if (session && session.userId === claims.sub) {
        targetFamilyId = session.familyId;
        targetUserId = session.userId;
      }
    } else if (input.refreshToken) {
      const session = await this.sessionStore.findByRefreshTokenHash(
        hashRefreshToken(input.refreshToken),
      );
      if (session) {
        targetFamilyId = session.familyId;
        targetUserId = session.userId;
      }
    }

    if (targetFamilyId) {
      await this.sessionStore.revokeSessionFamily(targetFamilyId, now);
      this.logger.log(
        `Revoked session family on logout ${JSON.stringify({
          userId: targetUserId,
          familyId: targetFamilyId,
          correlationId,
        })}`,
      );
    }

    return { revoked: true };
  }

  async listActiveSessions(
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<readonly SafeSessionSummary[]> {
    const sessions = await this.sessionStore.listActiveByUserId(actorUserId, now);
    return sessions.map(toSafeSessionSummary);
  }

  async revokeOwnedSession(
    actorUserId: string,
    targetSessionId: string,
    correlationId: string = randomUUID(),
  ): Promise<{ readonly revoked: true }> {
    const target = await this.sessionStore.findById(targetSessionId);
    if (!target || target.userId !== actorUserId) {
      throw new SessionAccessDeniedError();
    }

    await this.sessionStore.revokeSessionFamily(target.familyId, new Date());
    this.logger.log(
      `Revoked owned session ${JSON.stringify({
        userId: actorUserId,
        sessionId: targetSessionId,
        familyId: target.familyId,
        correlationId,
      })}`,
    );
    return { revoked: true };
  }

  async revokeAllUserSessions(
    userId: string,
    correlationId: string = randomUUID(),
  ): Promise<number> {
    const count = await this.sessionStore.revokeAllUserSessions(userId, new Date());
    this.logger.log(
      `Revoked all active sessions for user ${JSON.stringify({ userId, count, correlationId })}`,
    );
    return count;
  }
}
