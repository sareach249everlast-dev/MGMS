import { parseWebServerEnv } from "./env";

describe("parseWebServerEnv", () => {
  it("applies safe defaults in development", () => {
    const env = parseWebServerEnv({ NODE_ENV: "development" });
    expect(env.NODE_ENV).toBe("development");
    expect(env.API_GATEWAY_URL).toBe("http://localhost:4000");
  });

  it("requires AUTH_SECRET in production", () => {
    expect(() => parseWebServerEnv({ NODE_ENV: "production" })).toThrow(
      "AUTH_SECRET is required in production",
    );
  });

  it("rejects malformed API_GATEWAY_URL", () => {
    expect(() =>
      parseWebServerEnv({ NODE_ENV: "development", API_GATEWAY_URL: "not-a-url" }),
    ).toThrow("Invalid web BFF server environment configuration");
  });

  it("requires shared HTTPS storage on Vercel and remote production deployments", () => {
    const local = {
      NODE_ENV: "production",
      AUTH_SECRET: "x".repeat(32),
      AUTH_URL: "http://127.0.0.1:3000",
    };
    expect(() => parseWebServerEnv(local)).not.toThrow();
    expect(() => parseWebServerEnv({ ...local, AUTH_URL: "https://app.example.test" })).toThrow(
      "shared session store",
    );
    const hosted = { ...local, VERCEL: "1" };
    expect(() => parseWebServerEnv(hosted)).toThrow("shared session store");
    const kv = {
      BFF_SESSION_KV_URL: "https://kv.example.test",
      BFF_SESSION_KV_TOKEN: "test-session-kv-token",
    };
    expect(() => parseWebServerEnv({ ...hosted, ...kv })).not.toThrow();
    expect(() =>
      parseWebServerEnv({ ...hosted, ...kv, BFF_SESSION_KV_URL: "http://kv.example.test" }),
    ).toThrow("HTTPS");
  });
});
