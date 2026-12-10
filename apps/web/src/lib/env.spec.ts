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
});
