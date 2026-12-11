import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DOMAIN_EVENT_TYPES } from "@wgms/contracts";
import { SERVICE_ENV_TOKEN, type ServiceEnv } from "../../config/env.js";
import {
  AUTH_AUDIT_OUTBOX_PORT,
  type AuthAuditOutboxPort,
  type RecordAuthAuditEventInput,
} from "../../domain/audit/auth-audit-outbox.port.js";
import {
  CREDENTIAL_STORE_PORT,
  type CredentialStorePort,
} from "../../domain/credentials/credential-store.port.js";
import type { SafeCredentialSummary } from "../../domain/credentials/credential.entity.js";
import { validatePlaintextPassword } from "../../domain/credentials/password-policy.js";
import {
  AUTH_MAIL_ADAPTER_PORT,
  type AuthMailAdapterPort,
} from "../../domain/mail/auth-mail-adapter.port.js";
import {
  SESSION_STORE_PORT,
  type SessionStorePort,
} from "../../domain/sessions/session-store.port.js";
import {
  ACCOUNT_LOOKUP_PORT,
  ACTION_TOKEN_STORE_PORT,
  type AccountLookupPort,
  type ActionTokenStorePort,
} from "../../domain/tokens/action-token-store.port.js";
import {
  generateRawActionToken,
  hashActionToken,
  InvalidOrExpiredActionTokenError,
  normalizeEmailAddress,
  RegistrationDisabledError,
} from "../../domain/tokens/action-token.entity.js";
import { CredentialService } from "../credentials/credential.service.js";

export interface IssueTokenActionInput {
  readonly userId: string;
  readonly recipientEmail: string;
  readonly correlationId?: string;
}

export interface IssuedActionResult {
  readonly accepted: true;
  readonly expiresAt: string;
}

export interface RequestPasswordResetInput {
  readonly email: string;
  readonly correlationId?: string;
}

export interface GenericResetRequestResult {
  readonly accepted: true;
  readonly message: string;
}

export interface ResetPasswordWithTokenInput {
  readonly token: string;
  readonly newPassword: string;
  readonly correlationId?: string;
}

export interface CompleteInviteActivationInput {
  readonly token: string;
  readonly newPassword: string;
  readonly correlationId?: string;
}

const GENERIC_PASSWORD_RESET_MESSAGE =
  "If an eligible account exists, password reset instructions have been sent.";

/**
 * Coordinates admin/invite-only registration policy, single-use email verification,
 * invite activation, and enumeration-safe password reset flows.
 */
@Injectable()
export class AccountLifecycleService {
  private readonly logger = new Logger(AccountLifecycleService.name);

  constructor(
    @Inject(SERVICE_ENV_TOKEN) private readonly env: ServiceEnv,
    @Inject(ACTION_TOKEN_STORE_PORT) private readonly tokenStore: ActionTokenStorePort,
    @Inject(CREDENTIAL_STORE_PORT) private readonly credentialStore: CredentialStorePort,
    @Inject(AUTH_MAIL_ADAPTER_PORT) private readonly mailAdapter: AuthMailAdapterPort,
    @Inject(ACCOUNT_LOOKUP_PORT) private readonly accountLookup: AccountLookupPort,
    @Inject(CredentialService) private readonly credentialService: CredentialService,
    @Optional() @Inject(SESSION_STORE_PORT) private readonly sessionStore?: SessionStorePort,
    @Optional() @Inject(AUTH_AUDIT_OUTBOX_PORT) private readonly auditOutbox?: AuthAuditOutboxPort,
  ) {}

  private async emitAudit(input: RecordAuthAuditEventInput): Promise<void> {
    if (!this.auditOutbox) return;
    await this.auditOutbox.recordEvent(input).catch(() => undefined);
  }

  async attemptPublicSignup(correlationId: string = randomUUID()): Promise<never> {
    await this.emitAudit({
      eventType: DOMAIN_EVENT_TYPES.AUTH_PUBLIC_SIGNUP_BLOCKED,
      aggregateId: "00000000-0000-4000-8000-000000000000",
      actorId: null,
      resourceType: "RegistrationPolicy",
      resourceId: this.env.REGISTRATION_POLICY,
      correlationId,
      changes: { policy: this.env.REGISTRATION_POLICY, allowed: false },
    });
    throw new RegistrationDisabledError();
  }

  async issueEmailVerification(input: IssueTokenActionInput): Promise<IssuedActionResult> {
    const correlationId = input.correlationId ?? randomUUID();
    const credential = await this.credentialStore.findByUserId(input.userId);
    if (!credential || credential.disabledAt !== null) {
      throw new InvalidOrExpiredActionTokenError();
    }

    const now = new Date();
    const ttlSeconds = this.env.EMAIL_VERIFICATION_TTL_SECONDS;
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
    const rawToken = generateRawActionToken();

    const issued = await this.tokenStore.replaceActiveToken({
      userId: input.userId,
      purpose: "EMAIL_VERIFICATION",
      tokenHash: hashActionToken(rawToken),
      expiresAt,
      now,
    });

    const verificationUrl = new URL("/verify-email", this.env.AUTH_PUBLIC_ORIGIN);
    verificationUrl.searchParams.set("token", rawToken);

    try {
      await this.mailAdapter.sendVerificationEmail({
        recipientEmail: normalizeEmailAddress(input.recipientEmail),
        actionUrl: verificationUrl.toString(),
        expiresInMinutes: Math.max(1, Math.floor(ttlSeconds / 60)),
        correlationId,
      });
    } catch (error) {
      await this.tokenStore.revokeActiveTokensForUser(
        input.userId,
        "EMAIL_VERIFICATION",
        new Date(),
      );
      throw error;
    }

    this.logger.log(
      `Issued action token ${JSON.stringify({
        tokenId: issued.id,
        userId: issued.userId,
        purpose: issued.purpose,
        correlationId,
      })}`,
    );

    await this.emitAudit({
      eventType: DOMAIN_EVENT_TYPES.AUTH_VERIFICATION_ISSUED,
      aggregateId: issued.id,
      actorId: issued.userId,
      resourceType: "ActionToken",
      resourceId: issued.id,
      correlationId,
      changes: { purpose: issued.purpose },
      occurredAt: now,
    });

    return { accepted: true, expiresAt: expiresAt.toISOString() };
  }

  async verifyEmailWithToken(input: {
    readonly token: string;
    readonly correlationId?: string;
  }): Promise<SafeCredentialSummary> {
    const correlationId = input.correlationId ?? randomUUID();
    const trimmed = input.token.trim();
    if (!trimmed) {
      throw new InvalidOrExpiredActionTokenError();
    }

    const now = new Date();
    const consumed = await this.tokenStore.consumeValidToken({
      tokenHash: hashActionToken(trimmed),
      purpose: "EMAIL_VERIFICATION",
      now,
    });
    if (!consumed) {
      throw new InvalidOrExpiredActionTokenError();
    }

    const credential = await this.credentialStore.findByUserId(consumed.userId);
    if (!credential || credential.disabledAt !== null) {
      throw new InvalidOrExpiredActionTokenError();
    }

    const updated = await this.credentialService.markVerified(
      credential.userId,
      credential.version,
      now,
    );
    this.logger.log(
      `Verified account email ${JSON.stringify({
        userId: updated.userId,
        tokenId: consumed.id,
        correlationId,
      })}`,
    );
    await this.emitAudit({
      eventType: DOMAIN_EVENT_TYPES.AUTH_EMAIL_VERIFIED,
      aggregateId: updated.userId,
      aggregateVersion: updated.version,
      actorId: updated.userId,
      resourceType: "Credential",
      resourceId: updated.userId,
      correlationId,
      changes: { tokenId: consumed.id, verified: true },
      occurredAt: now,
    });
    return updated;
  }

  async issueInviteActivation(input: IssueTokenActionInput): Promise<IssuedActionResult> {
    const correlationId = input.correlationId ?? randomUUID();
    const now = new Date();
    const ttlSeconds = this.env.INVITE_TOKEN_TTL_SECONDS;
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
    const rawToken = generateRawActionToken();

    const issued = await this.tokenStore.replaceActiveToken({
      userId: input.userId,
      purpose: "INVITE_ACTIVATION",
      tokenHash: hashActionToken(rawToken),
      expiresAt,
      now,
    });

    const activationUrl = new URL("/activate", this.env.AUTH_PUBLIC_ORIGIN);
    activationUrl.searchParams.set("token", rawToken);

    try {
      await this.mailAdapter.sendInviteActivationEmail({
        recipientEmail: normalizeEmailAddress(input.recipientEmail),
        actionUrl: activationUrl.toString(),
        expiresInMinutes: Math.max(1, Math.floor(ttlSeconds / 60)),
        correlationId,
      });
    } catch (error) {
      await this.tokenStore.revokeActiveTokensForUser(
        input.userId,
        "INVITE_ACTIVATION",
        new Date(),
      );
      throw error;
    }

    this.logger.log(
      `Issued action token ${JSON.stringify({
        tokenId: issued.id,
        userId: issued.userId,
        purpose: issued.purpose,
        correlationId,
      })}`,
    );

    await this.emitAudit({
      eventType: DOMAIN_EVENT_TYPES.AUTH_INVITE_ISSUED,
      aggregateId: issued.id,
      actorId: issued.userId,
      resourceType: "ActionToken",
      resourceId: issued.id,
      correlationId,
      changes: { purpose: issued.purpose },
      occurredAt: now,
    });

    return { accepted: true, expiresAt: expiresAt.toISOString() };
  }

  async completeInviteActivation(
    input: CompleteInviteActivationInput,
  ): Promise<SafeCredentialSummary> {
    const correlationId = input.correlationId ?? randomUUID();
    validatePlaintextPassword(input.newPassword);

    const trimmed = input.token.trim();
    if (!trimmed) {
      throw new InvalidOrExpiredActionTokenError();
    }

    const now = new Date();
    const consumed = await this.tokenStore.consumeValidToken({
      tokenHash: hashActionToken(trimmed),
      purpose: "INVITE_ACTIVATION",
      now,
    });
    if (!consumed) {
      throw new InvalidOrExpiredActionTokenError();
    }

    const existing = await this.credentialStore.findByUserId(consumed.userId);
    let summary: SafeCredentialSummary;
    if (!existing) {
      summary = await this.credentialService.provisionCredential({
        userId: consumed.userId,
        password: input.newPassword,
        verifiedAt: now,
      });
    } else {
      if (existing.disabledAt !== null) {
        throw new InvalidOrExpiredActionTokenError();
      }
      const reset = await this.credentialService.resetPasswordHash({
        userId: existing.userId,
        newPassword: input.newPassword,
        expectedVersion: existing.version,
      });
      summary = reset.isVerified
        ? reset
        : await this.credentialService.markVerified(existing.userId, reset.version, now);
    }

    this.logger.log(
      `Completed invite activation ${JSON.stringify({
        userId: summary.userId,
        tokenId: consumed.id,
        correlationId,
      })}`,
    );
    await this.emitAudit({
      eventType: DOMAIN_EVENT_TYPES.AUTH_INVITE_ACTIVATED,
      aggregateId: summary.userId,
      aggregateVersion: summary.version,
      actorId: summary.userId,
      resourceType: "Credential",
      resourceId: summary.userId,
      correlationId,
      changes: { tokenId: consumed.id, activated: true },
      occurredAt: now,
    });
    return summary;
  }

  /**
   * Enumeration-safe password reset trigger: returns identical response regardless of account status.
   */
  async requestPasswordReset(input: RequestPasswordResetInput): Promise<GenericResetRequestResult> {
    const correlationId = input.correlationId ?? randomUUID();
    const emailNormalized = normalizeEmailAddress(input.email);
    const account = await this.accountLookup.findByEmailNormalized(emailNormalized);

    if (!account || !account.isActive) {
      hashActionToken(emailNormalized);
      return {
        accepted: true,
        message: GENERIC_PASSWORD_RESET_MESSAGE,
      };
    }

    const credential = await this.credentialStore.findByUserId(account.userId);
    if (!credential || credential.disabledAt !== null) {
      return {
        accepted: true,
        message: GENERIC_PASSWORD_RESET_MESSAGE,
      };
    }

    const now = new Date();
    const ttlSeconds = this.env.PASSWORD_RESET_TTL_SECONDS;
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
    const rawToken = generateRawActionToken();

    const issued = await this.tokenStore.replaceActiveToken({
      userId: account.userId,
      purpose: "PASSWORD_RESET",
      tokenHash: hashActionToken(rawToken),
      expiresAt,
      now,
    });

    const resetUrl = new URL("/reset-password", this.env.AUTH_PUBLIC_ORIGIN);
    resetUrl.searchParams.set("token", rawToken);

    try {
      await this.mailAdapter.sendPasswordResetEmail({
        recipientEmail: emailNormalized,
        actionUrl: resetUrl.toString(),
        expiresInMinutes: Math.max(1, Math.floor(ttlSeconds / 60)),
        correlationId,
      });
      this.logger.log(
        `Dispatched password reset ${JSON.stringify({
          tokenId: issued.id,
          userId: issued.userId,
          purpose: issued.purpose,
          correlationId,
        })}`,
      );
      await this.emitAudit({
        eventType: DOMAIN_EVENT_TYPES.AUTH_PASSWORD_RESET_REQUESTED,
        aggregateId: issued.id,
        actorId: issued.userId,
        resourceType: "ActionToken",
        resourceId: issued.id,
        correlationId,
        changes: { purpose: issued.purpose },
        occurredAt: now,
      });
    } catch {
      await this.tokenStore.revokeActiveTokensForUser(account.userId, "PASSWORD_RESET", new Date());
      this.logger.warn(
        `Password reset email dispatch failed ${JSON.stringify({
          userId: account.userId,
          correlationId,
        })}`,
      );
    }

    return {
      accepted: true,
      message: GENERIC_PASSWORD_RESET_MESSAGE,
    };
  }

  async resetPasswordWithToken(
    input: ResetPasswordWithTokenInput,
  ): Promise<{ readonly reset: true }> {
    const correlationId = input.correlationId ?? randomUUID();
    validatePlaintextPassword(input.newPassword);

    const trimmed = input.token.trim();
    if (!trimmed) {
      throw new InvalidOrExpiredActionTokenError();
    }

    const now = new Date();
    const consumed = await this.tokenStore.consumeValidToken({
      tokenHash: hashActionToken(trimmed),
      purpose: "PASSWORD_RESET",
      now,
    });
    if (!consumed) {
      throw new InvalidOrExpiredActionTokenError();
    }

    const credential = await this.credentialStore.findByUserId(consumed.userId);
    if (!credential || credential.disabledAt !== null) {
      throw new InvalidOrExpiredActionTokenError();
    }

    await this.credentialService.resetPasswordHash({
      userId: credential.userId,
      newPassword: input.newPassword,
      expectedVersion: credential.version,
    });
    if (this.sessionStore) {
      await this.sessionStore.revokeAllUserSessions(credential.userId, new Date());
    }

    this.logger.log(
      `Reset credential via action token ${JSON.stringify({
        userId: credential.userId,
        tokenId: consumed.id,
        correlationId,
      })}`,
    );

    await this.emitAudit({
      eventType: DOMAIN_EVENT_TYPES.AUTH_PASSWORD_RESET_COMPLETED,
      aggregateId: credential.userId,
      aggregateVersion: credential.version + 1,
      actorId: credential.userId,
      resourceType: "Credential",
      resourceId: credential.userId,
      correlationId,
      changes: { tokenId: consumed.id, sessionsRevoked: Boolean(this.sessionStore) },
      occurredAt: now,
    });

    return { reset: true };
  }
}
