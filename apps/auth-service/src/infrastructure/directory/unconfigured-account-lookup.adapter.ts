import { Injectable } from "@nestjs/common";
import type { AccountIdentity } from "../../domain/tokens/action-token.entity.js";
import type { AccountLookupPort } from "../../domain/tokens/action-token-store.port.js";

/**
 * Default AccountLookupPort until user-service directory lookup is wired in WG-S2-04.
 * Always returns null so password reset fails closed and remains enumeration-safe.
 */
@Injectable()
export class UnconfiguredAccountLookupAdapter implements AccountLookupPort {
  async findByEmailNormalized(_emailNormalized: string): Promise<AccountIdentity | null> {
    return null;
  }
}
