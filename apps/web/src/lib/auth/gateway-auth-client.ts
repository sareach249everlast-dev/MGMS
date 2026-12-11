import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { WebServerEnv } from "@/lib/env";

const issuedTokensEnvelopeSchema = z.object({
  data: z.object({
    accessToken: z.string().min(1),
    refreshToken: z.string().min(1),
    tokenType: z.literal("Bearer"),
    expiresIn: z.number().int().positive(),
    refreshExpiresIn: z.number().int().positive(),
    sessionId: z.string().uuid(),
  }),
});

const selfProfileEnvelopeSchema = z.object({
  data: z.object({
    id: z.string().uuid(),
    emailNormalized: z.string().email(),
    displayName: z.string().min(1),
    preferences: z.object({ theme: z.enum(["light", "dark", "system"]) }).nullish(),
    status: z.enum(["INVITED", "ACTIVE", "DISABLED"]),
    authzVersion: z.number().int().positive(),
  }),
});

const selfPermissionsEnvelopeSchema = z.object({
  data: z.object({
    userId: z.string().uuid(),
    authzVersion: z.number().int().positive(),
    platformPermissions: z.array(z.string()),
  }),
});

export type IssuedGatewayTokens = z.infer<typeof issuedTokensEnvelopeSchema>["data"];
export type GatewayUserProfile = z.infer<typeof selfProfileEnvelopeSchema>["data"];

export class GatewayAuthError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "GatewayAuthError";
    this.status = status;
  }
}

async function fetchGatewayJson<T>(
  env: WebServerEnv,
  path: string,
  init: RequestInit & { correlationId?: string; accessToken?: string },
  schema: z.ZodType<T>,
): Promise<T> {
  const url = new URL(path, env.API_GATEWAY_URL);
  const headers = new Headers(init.headers);
  headers.set("accept", "application/json");
  headers.set("x-correlation-id", init.correlationId ?? randomUUID());
  if (init.body !== undefined && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  if (init.accessToken) {
    headers.set("authorization", `Bearer ${init.accessToken}`);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw new GatewayAuthError(503, "Authentication gateway unavailable");
  }

  if (!response.ok) {
    throw new GatewayAuthError(
      response.status,
      response.status === 401 ? "Authentication failed" : "Gateway request rejected",
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new GatewayAuthError(503, "Invalid upstream gateway response");
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new GatewayAuthError(503, "Malformed upstream gateway payload");
  }
  return parsed.data;
}

export async function loginWithGateway(
  env: WebServerEnv,
  credentials: { readonly email: string; readonly password: string },
  correlationId = randomUUID(),
): Promise<{ readonly tokens: IssuedGatewayTokens; readonly profile: GatewayUserProfile }> {
  const issued = await fetchGatewayJson(
    env,
    "/api/v1/auth/login",
    {
      method: "POST",
      body: JSON.stringify(credentials),
      correlationId,
    },
    issuedTokensEnvelopeSchema,
  );

  const profile = await fetchGatewayProfile(env, issued.data.accessToken, correlationId);
  return { tokens: issued.data, profile };
}

export async function refreshWithGateway(
  env: WebServerEnv,
  refreshToken: string,
  correlationId = randomUUID(),
): Promise<IssuedGatewayTokens> {
  const refreshed = await fetchGatewayJson(
    env,
    "/api/v1/auth/refresh",
    {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
      correlationId,
    },
    issuedTokensEnvelopeSchema,
  );
  return refreshed.data;
}

export async function logoutWithGateway(
  env: WebServerEnv,
  params: { readonly accessToken?: string; readonly refreshToken?: string },
  correlationId = randomUUID(),
): Promise<void> {
  const url = new URL("/api/v1/auth/logout", env.API_GATEWAY_URL);
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-correlation-id": correlationId,
  };
  if (params.accessToken) {
    headers.authorization = `Bearer ${params.accessToken}`;
  }
  await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(params.refreshToken ? { refreshToken: params.refreshToken } : {}),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  }).catch(() => undefined);
}

export async function fetchGatewayProfile(
  env: WebServerEnv,
  accessToken: string,
  correlationId = randomUUID(),
): Promise<GatewayUserProfile> {
  const envelope = await fetchGatewayJson(
    env,
    "/api/v1/me",
    { method: "GET", accessToken, correlationId },
    selfProfileEnvelopeSchema,
  );
  return envelope.data;
}

export async function fetchGatewayPlatformPermissions(
  env: WebServerEnv,
  accessToken: string,
  correlationId = randomUUID(),
): Promise<readonly string[]> {
  const envelope = await fetchGatewayJson(
    env,
    "/api/v1/me/permissions",
    { method: "GET", accessToken, correlationId },
    selfPermissionsEnvelopeSchema,
  );
  return envelope.data.platformPermissions;
}
