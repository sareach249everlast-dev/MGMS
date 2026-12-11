import { z } from "zod";

const serviceEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().min(1).default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  SERVICE_NAME: z.string().min(1).default("auth-service"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug"]).default("info"),
  DATABASE_URL: z.string().url().optional(),
  REGISTRATION_POLICY: z.enum(["ADMIN_INVITE_ONLY"]).default("ADMIN_INVITE_ONLY"),
  AUTH_PUBLIC_ORIGIN: z.string().url().default("http://localhost:3000"),
  EMAIL_VERIFICATION_TTL_SECONDS: z.coerce.number().int().min(300).max(86_400).default(1800),
  INVITE_TOKEN_TTL_SECONDS: z.coerce.number().int().min(300).max(604_800).default(86_400),
  PASSWORD_RESET_TTL_SECONDS: z.coerce.number().int().min(300).max(3600).default(900),
  MAIL_PROVIDER: z.enum(["synthetic", "resend"]).default("synthetic"),
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().email().default("noreply@example.test"),
  RESEND_API_BASE_URL: z.string().url().default("https://api.resend.com"),
  JWT_ISSUER: z.string().url().default("http://localhost:4001"),
  JWT_AUDIENCE: z.string().min(1).default("wgms-api"),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(600),
  REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().min(300).max(2_592_000).default(604_800),
  JWT_SIGNING_PRIVATE_KEY_PEM: z.string().min(1).optional(),
  JWT_PREVIOUS_PUBLIC_KEY_PEM: z.string().min(1).optional(),
  USER_SERVICE_ORIGIN: z.url({ protocol: /^https?$/ }).optional(),
  INTERNAL_SERVICE_TOKEN: z.string().min(32).optional(),
  BROKER_URL: z.url({ protocol: /^amqps?$/ }).optional(),
  OUTBOX_RELAY_INTERVAL_MS: z.coerce.number().int().min(100).max(60_000).default(1000),
});

export type ServiceEnv = z.infer<typeof serviceEnvSchema>;

export const SERVICE_ENV_TOKEN = Symbol("SERVICE_ENV_TOKEN");

/**
 * Validates startup environment variables for auth-service without exposing secrets.
 */
export function parseServiceEnv(
  rawEnv: Record<string, string | undefined> = process.env,
): ServiceEnv {
  const parsed = serviceEnvSchema.safeParse({
    NODE_ENV: rawEnv.NODE_ENV,
    HOST: rawEnv.HOST,
    PORT: rawEnv.PORT,
    SERVICE_NAME: rawEnv.SERVICE_NAME,
    LOG_LEVEL: rawEnv.LOG_LEVEL,
    DATABASE_URL: rawEnv.DATABASE_URL ?? rawEnv.AUTH_DATABASE_URL,
    REGISTRATION_POLICY: rawEnv.REGISTRATION_POLICY || undefined,
    AUTH_PUBLIC_ORIGIN: rawEnv.AUTH_PUBLIC_ORIGIN || undefined,
    EMAIL_VERIFICATION_TTL_SECONDS: rawEnv.EMAIL_VERIFICATION_TTL_SECONDS || undefined,
    INVITE_TOKEN_TTL_SECONDS: rawEnv.INVITE_TOKEN_TTL_SECONDS || undefined,
    PASSWORD_RESET_TTL_SECONDS: rawEnv.PASSWORD_RESET_TTL_SECONDS || undefined,
    MAIL_PROVIDER: rawEnv.MAIL_PROVIDER || undefined,
    RESEND_API_KEY: rawEnv.RESEND_API_KEY || undefined,
    EMAIL_FROM: rawEnv.EMAIL_FROM || undefined,
    RESEND_API_BASE_URL: rawEnv.RESEND_API_BASE_URL || undefined,
    JWT_ISSUER: rawEnv.JWT_ISSUER || undefined,
    JWT_AUDIENCE: rawEnv.JWT_AUDIENCE || undefined,
    ACCESS_TOKEN_TTL_SECONDS: rawEnv.ACCESS_TOKEN_TTL_SECONDS || undefined,
    REFRESH_TOKEN_TTL_SECONDS: rawEnv.REFRESH_TOKEN_TTL_SECONDS || undefined,
    JWT_SIGNING_PRIVATE_KEY_PEM: rawEnv.JWT_SIGNING_PRIVATE_KEY_PEM || undefined,
    JWT_PREVIOUS_PUBLIC_KEY_PEM: rawEnv.JWT_PREVIOUS_PUBLIC_KEY_PEM || undefined,
    USER_SERVICE_ORIGIN: rawEnv.USER_SERVICE_ORIGIN || undefined,
    INTERNAL_SERVICE_TOKEN: rawEnv.INTERNAL_SERVICE_TOKEN || undefined,
    BROKER_URL: rawEnv.BROKER_URL || undefined,
    OUTBOX_RELAY_INTERVAL_MS: rawEnv.OUTBOX_RELAY_INTERVAL_MS || undefined,
  });
  if (!parsed.success) {
    throw new Error("Invalid environment configuration for auth-service");
  }
  if (parsed.data.NODE_ENV === "production" && !parsed.data.DATABASE_URL) {
    throw new Error("DATABASE_URL is required in production for auth-service");
  }
  if (parsed.data.NODE_ENV === "production" && !parsed.data.JWT_SIGNING_PRIVATE_KEY_PEM) {
    throw new Error("JWT_SIGNING_PRIVATE_KEY_PEM is required in production for auth-service");
  }
  if (parsed.data.MAIL_PROVIDER === "resend" && !parsed.data.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is required when MAIL_PROVIDER=resend");
  }
  return parsed.data;
}
