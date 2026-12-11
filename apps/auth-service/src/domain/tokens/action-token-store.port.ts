import type {
  AccountIdentity,
  ActionTokenPurpose,
  ActionTokenRecord,
} from "./action-token.entity.js";

export const ACTION_TOKEN_STORE_PORT = Symbol("ACTION_TOKEN_STORE_PORT");
export const ACCOUNT_LOOKUP_PORT = Symbol("ACCOUNT_LOOKUP_PORT");

export interface IssueActionTokenInput {
  readonly userId: string;
  readonly purpose: ActionTokenPurpose;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly now: Date;
}

export interface ConsumeActionTokenInput {
  readonly tokenHash: string;
  readonly purpose: ActionTokenPurpose;
  readonly now: Date;
}

export interface ActionTokenStorePort {
  replaceActiveToken(input: IssueActionTokenInput): Promise<ActionTokenRecord>;
  consumeValidToken(input: ConsumeActionTokenInput): Promise<ActionTokenRecord | null>;
  revokeActiveTokensForUser(
    userId: string,
    purpose: ActionTokenPurpose,
    now: Date,
  ): Promise<number>;
}

export interface AccountLookupPort {
  findByEmailNormalized(emailNormalized: string): Promise<AccountIdentity | null>;
  findByUserId?(userId: string): Promise<AccountIdentity | null>;
}
