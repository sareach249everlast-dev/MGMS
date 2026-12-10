import { z } from "zod";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  AUTH_SECRET: z.string().min(32).optional(),
  API_GATEWAY_URL: z.string().url().default("http://localhost:4000"),
});

export type WebServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Parses and validates server-only web BFF environment configuration.
 * Never logs or serializes secret values.
 */
export function parseWebServerEnv(
  rawEnv: Record<string, string | undefined> = process.env,
): WebServerEnv {
  const parsed = serverEnvSchema.safeParse({
    NODE_ENV: rawEnv.NODE_ENV,
    AUTH_SECRET: rawEnv.AUTH_SECRET,
    API_GATEWAY_URL: rawEnv.API_GATEWAY_URL,
  });
  if (!parsed.success) {
    throw new Error("Invalid web BFF server environment configuration");
  }
  if (parsed.data.NODE_ENV === "production" && !parsed.data.AUTH_SECRET) {
    throw new Error("AUTH_SECRET is required in production");
  }
  return parsed.data;
}
