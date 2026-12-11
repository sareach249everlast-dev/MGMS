import { Inject, Injectable } from "@nestjs/common";
import { z } from "zod";
import { SERVICE_ENV_TOKEN, type ServiceEnv } from "../../config/env.js";
import type { AccountIdentity } from "../../domain/tokens/action-token.entity.js";
import type { AccountLookupPort } from "../../domain/tokens/action-token-store.port.js";

const REQUEST_TIMEOUT_MS = 2000;

const lookupPayloadSchema = z.object({
  data: z.object({
    userId: z.string().uuid(),
    emailNormalized: z.string().email(),
    isActive: z.boolean(),
    authzVersion: z.number().int().positive(),
  }),
});

/**
 * Private HTTP AccountLookupPort querying user-service internal endpoints.
 * Fails closed when user-service is unreachable so revoked users cannot retain stale sessions.
 */
@Injectable()
export class HttpUserAccountLookupAdapter implements AccountLookupPort {
  constructor(@Inject(SERVICE_ENV_TOKEN) private readonly env: ServiceEnv) {}

  async findByEmailNormalized(emailNormalized: string): Promise<AccountIdentity | null> {
    if (!this.env.USER_SERVICE_ORIGIN || !this.env.INTERNAL_SERVICE_TOKEN) {
      return null;
    }
    const url = new URL("/internal/users/by-email", this.env.USER_SERVICE_ORIGIN);
    url.searchParams.set("email", emailNormalized);
    return this.fetchAccountSnapshot(url);
  }

  async findByUserId(userId: string): Promise<AccountIdentity | null> {
    if (!this.env.USER_SERVICE_ORIGIN || !this.env.INTERNAL_SERVICE_TOKEN) {
      return null;
    }
    const url = new URL(
      `/internal/users/${encodeURIComponent(userId)}/authz`,
      this.env.USER_SERVICE_ORIGIN,
    );
    return this.fetchAccountSnapshot(url);
  }

  private async fetchAccountSnapshot(url: URL): Promise<AccountIdentity | null> {
    const response = await fetch(url, {
      headers: {
        authorization: `Bearer ${this.env.INTERNAL_SERVICE_TOKEN ?? ""}`,
      },
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new Error(`User directory lookup failed with status ${response.status}`);
    }

    const parsed = lookupPayloadSchema.safeParse(await response.json());
    if (!parsed.success) {
      throw new Error("Invalid response payload from user-service directory lookup");
    }
    return parsed.data.data;
  }
}
