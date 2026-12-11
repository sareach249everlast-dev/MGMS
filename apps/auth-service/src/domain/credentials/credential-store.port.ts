import type { CredentialRecord } from "./credential.entity.js";

export const CREDENTIAL_STORE_PORT = Symbol("CREDENTIAL_STORE_PORT");
export const PASSWORD_HASHER_PORT = Symbol("PASSWORD_HASHER_PORT");

export interface CreateCredentialRecordInput {
  readonly userId: string;
  readonly passwordHash: string;
  readonly verifiedAt?: Date | null;
}

export interface UpdatePasswordHashInput {
  readonly userId: string;
  readonly passwordHash: string;
  readonly expectedVersion: number;
}

export interface VerifyCredentialInput {
  readonly userId: string;
  readonly verifiedAt: Date;
  readonly expectedVersion: number;
}

export interface DisableCredentialInput {
  readonly userId: string;
  readonly disabledAt: Date | null;
  readonly expectedVersion: number;
}

export interface CredentialStorePort {
  findByUserId(userId: string): Promise<CredentialRecord | null>;
  create(input: CreateCredentialRecordInput): Promise<CredentialRecord>;
  updatePasswordHash(input: UpdatePasswordHashInput): Promise<CredentialRecord>;
  markVerified(input: VerifyCredentialInput): Promise<CredentialRecord>;
  setDisabled(input: DisableCredentialInput): Promise<CredentialRecord>;
}

export interface PasswordHasherPort {
  hash(plaintext: string): Promise<string>;
  verify(storedHash: string, candidate: string): Promise<boolean>;
  verifyTimingDummy(candidate: string): Promise<void>;
  needsRehash(storedHash: string): boolean;
}
