import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  CREDENTIAL_STORE_PORT,
  type CredentialStorePort,
  PASSWORD_HASHER_PORT,
  type PasswordHasherPort,
} from "../../domain/credentials/credential-store.port.js";
import {
  CredentialDisabledError,
  CredentialNotFoundError,
  InvalidCurrentPasswordError,
  type SafeCredentialSummary,
  type VerifyPasswordResult,
  toLogSafeCredentialMetadata,
  toSafeCredentialSummary,
} from "../../domain/credentials/credential.entity.js";
import { validatePlaintextPassword } from "../../domain/credentials/password-policy.js";

export interface ProvisionCredentialInput {
  readonly userId: string;
  readonly password: string;
  readonly verifiedAt?: Date | null;
}

export interface VerifyPasswordInput {
  readonly userId: string;
  readonly password: string;
}

export interface RotatePasswordInput {
  readonly userId: string;
  readonly currentPassword: string;
  readonly newPassword: string;
  readonly expectedVersion: number;
}

export interface ResetPasswordHashInput {
  readonly userId: string;
  readonly newPassword: string;
  readonly expectedVersion: number;
}

/**
 * Application service coordinating credential creation, verification, rotation, and state transitions.
 * Never persists plaintext passwords or emits plaintext passwords or hashes in logs or return values.
 */
@Injectable()
export class CredentialService {
  private readonly logger = new Logger(CredentialService.name);

  constructor(
    @Inject(CREDENTIAL_STORE_PORT) private readonly store: CredentialStorePort,
    @Inject(PASSWORD_HASHER_PORT) private readonly hasher: PasswordHasherPort,
  ) {}

  async provisionCredential(input: ProvisionCredentialInput): Promise<SafeCredentialSummary> {
    validatePlaintextPassword(input.password);
    const passwordHash = await this.hasher.hash(input.password);
    const created = await this.store.create({
      userId: input.userId,
      passwordHash,
      verifiedAt: input.verifiedAt ?? null,
    });
    this.logger.log(
      `Provisioned credential ${JSON.stringify(toLogSafeCredentialMetadata(created))}`,
    );
    return toSafeCredentialSummary(created);
  }

  async verifyPassword(input: VerifyPasswordInput): Promise<VerifyPasswordResult> {
    const existing = await this.store.findByUserId(input.userId);
    if (!existing) {
      await this.hasher.verifyTimingDummy(input.password);
      return { authenticated: false, reason: "INVALID_CREDENTIALS" };
    }

    const matches = await this.hasher.verify(existing.passwordHash, input.password);
    if (!matches) {
      return { authenticated: false, reason: "INVALID_CREDENTIALS" };
    }

    if (existing.disabledAt !== null) {
      return { authenticated: false, reason: "CREDENTIAL_DISABLED" };
    }

    let activeRecord = existing;
    if (this.hasher.needsRehash(existing.passwordHash)) {
      const upgradedHash = await this.hasher.hash(input.password);
      activeRecord = await this.store.updatePasswordHash({
        userId: existing.userId,
        passwordHash: upgradedHash,
        expectedVersion: existing.version,
      });
      this.logger.log(
        `Rehashed credential ${JSON.stringify(toLogSafeCredentialMetadata(activeRecord))}`,
      );
    }

    return {
      authenticated: true,
      credential: toSafeCredentialSummary(activeRecord),
    };
  }

  async rotatePassword(input: RotatePasswordInput): Promise<SafeCredentialSummary> {
    const existing = await this.store.findByUserId(input.userId);
    if (!existing) {
      throw new CredentialNotFoundError(input.userId);
    }
    if (existing.disabledAt !== null) {
      throw new CredentialDisabledError(input.userId);
    }

    const matches = await this.hasher.verify(existing.passwordHash, input.currentPassword);
    if (!matches) {
      throw new InvalidCurrentPasswordError();
    }

    validatePlaintextPassword(input.newPassword);
    const passwordHash = await this.hasher.hash(input.newPassword);
    const updated = await this.store.updatePasswordHash({
      userId: input.userId,
      passwordHash,
      expectedVersion: input.expectedVersion,
    });
    this.logger.log(
      `Rotated credential password ${JSON.stringify(toLogSafeCredentialMetadata(updated))}`,
    );
    return toSafeCredentialSummary(updated);
  }

  async resetPasswordHash(input: ResetPasswordHashInput): Promise<SafeCredentialSummary> {
    validatePlaintextPassword(input.newPassword);
    const passwordHash = await this.hasher.hash(input.newPassword);
    const updated = await this.store.updatePasswordHash({
      userId: input.userId,
      passwordHash,
      expectedVersion: input.expectedVersion,
    });
    this.logger.log(
      `Reset credential password ${JSON.stringify(toLogSafeCredentialMetadata(updated))}`,
    );
    return toSafeCredentialSummary(updated);
  }

  async markVerified(
    userId: string,
    expectedVersion: number,
    verifiedAt: Date = new Date(),
  ): Promise<SafeCredentialSummary> {
    const updated = await this.store.markVerified({
      userId,
      expectedVersion,
      verifiedAt,
    });
    this.logger.log(`Verified credential ${JSON.stringify(toLogSafeCredentialMetadata(updated))}`);
    return toSafeCredentialSummary(updated);
  }

  async setDisabled(
    userId: string,
    disabled: boolean,
    expectedVersion: number,
  ): Promise<SafeCredentialSummary> {
    const updated = await this.store.setDisabled({
      userId,
      disabledAt: disabled ? new Date() : null,
      expectedVersion,
    });
    this.logger.log(
      `Updated credential status ${JSON.stringify(toLogSafeCredentialMetadata(updated))}`,
    );
    return toSafeCredentialSummary(updated);
  }
}
