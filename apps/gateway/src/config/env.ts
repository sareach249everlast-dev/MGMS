import { z } from "zod";

const serviceEnvSchema = z.object({
  GATEWAY_MONITOR_TOKEN: z.string().min(32).optional(),
  AUTH_SERVICE_ORIGIN: z.url({ protocol: /^https?$/ }).optional(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().min(1).default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  SERVICE_NAME: z.string().min(1).default("gateway"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug"]).default("info"),
});

export type ServiceEnv = z.infer<typeof serviceEnvSchema>;

export const SERVICE_ENV_TOKEN = Symbol("SERVICE_ENV_TOKEN");

/**
 * Validates startup environment variables for gateway without exposing secrets.
 */
export function parseServiceEnv(
  rawEnv: Record<string, string | undefined> = process.env,
): ServiceEnv {
  const parsed = serviceEnvSchema.safeParse({
    GATEWAY_MONITOR_TOKEN: rawEnv.GATEWAY_MONITOR_TOKEN || undefined,
    AUTH_SERVICE_ORIGIN: rawEnv.AUTH_SERVICE_ORIGIN || undefined,
    NODE_ENV: rawEnv.NODE_ENV,
    HOST: rawEnv.HOST,
    PORT: rawEnv.PORT,
    SERVICE_NAME: rawEnv.SERVICE_NAME,
    LOG_LEVEL: rawEnv.LOG_LEVEL,
  });
  if (!parsed.success) {
    throw new Error("Invalid environment configuration for gateway");
  }
  return parsed.data;
}
