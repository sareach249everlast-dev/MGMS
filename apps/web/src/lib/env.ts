import { randomBytes } from "node:crypto";
import { z } from "zod";

const serverEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    AUTH_SECRET: z.string().min(32).optional(),
    AUTH_URL: z.url({ protocol: /^https?$/ }).optional(),
    AUTH_TRUST_HOST: z.enum(["true", "false"]).optional(),
    API_GATEWAY_URL: z.string().url().default("http://localhost:4000"),
    BFF_SESSION_KV_URL: z.url({ protocol: /^https?$/ }).optional(),
    BFF_SESSION_KV_TOKEN: z.string().min(16).optional(),
  })
  .refine(
    (data) =>
      (data.BFF_SESSION_KV_URL === undefined && data.BFF_SESSION_KV_TOKEN === undefined) ||
      (data.BFF_SESSION_KV_URL !== undefined && data.BFF_SESSION_KV_TOKEN !== undefined),
    {
      message: "BFF_SESSION_KV_URL and BFF_SESSION_KV_TOKEN must be configured together",
    },
  );

export type WebServerEnv = z.infer<typeof serverEnvSchema>;

const DEV_SECRET_SYMBOL = Symbol.for("wgms.web.ephemeralAuthSecret");

/**
 * Parses and validates server-only web BFF environment configuration.
 * Never logs or serializes secret values.
 */
export function parseWebServerEnv(
  rawEnv: Record<string, string | undefined> = process.env,
): WebServerEnv {
  const parsed = serverEnvSchema.safeParse({
    NODE_ENV: rawEnv.NODE_ENV,
    AUTH_SECRET: rawEnv.AUTH_SECRET || undefined,
    AUTH_URL: rawEnv.AUTH_URL || undefined,
    AUTH_TRUST_HOST: rawEnv.AUTH_TRUST_HOST || undefined,
    API_GATEWAY_URL: rawEnv.API_GATEWAY_URL || undefined,
    BFF_SESSION_KV_URL: rawEnv.BFF_SESSION_KV_URL || undefined,
    BFF_SESSION_KV_TOKEN: rawEnv.BFF_SESSION_KV_TOKEN || undefined,
  });
  if (!parsed.success) {
    throw new Error("Invalid web BFF server environment configuration");
  }
  if (parsed.data.NODE_ENV === "production" && !parsed.data.AUTH_SECRET) {
    throw new Error("AUTH_SECRET is required in production");
  }
  const localOrigin = parsed.data.AUTH_URL && new URL(parsed.data.AUTH_URL);
  const localSmoke =
    localOrigin && ["localhost", "127.0.0.1", "[::1]"].includes(localOrigin.hostname);
  if (rawEnv.VERCEL === "1" || (parsed.data.NODE_ENV === "production" && !localSmoke)) {
    if (
      !parsed.data.BFF_SESSION_KV_URL?.startsWith("https://") ||
      !parsed.data.BFF_SESSION_KV_TOKEN
    ) {
      throw new Error("Hosted BFF requires an HTTPS shared session store and its token");
    }
  }
  return parsed.data;
}

/**
 * Returns the configured AUTH_SECRET or an ephemeral per-process CSPRNG fallback for non-production.
 */
export function resolveBffSecret(env: WebServerEnv): string {
  if (env.AUTH_SECRET) {
    return env.AUTH_SECRET;
  }
  if (env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET is required in production");
  }
  const globalStore = globalThis as Record<symbol, string | undefined>;
  if (!globalStore[DEV_SECRET_SYMBOL]) {
    globalStore[DEV_SECRET_SYMBOL] = randomBytes(32).toString("hex");
  }
  return globalStore[DEV_SECRET_SYMBOL];
}
