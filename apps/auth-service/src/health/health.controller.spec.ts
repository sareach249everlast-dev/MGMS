import { parseServiceEnv } from "../config/env.js";
import { HealthController } from "./health.controller.js";

describe("auth-service health and env", () => {
  it("parses default environment safely", () => {
    const env = parseServiceEnv({ NODE_ENV: "test" });
    expect(env.SERVICE_NAME).toBe("auth-service");
    expect(env.PORT).toBe(4001);
  });

  it("requires DATABASE_URL in production", () => {
    expect(() => parseServiceEnv({ NODE_ENV: "production" })).toThrow(
      "DATABASE_URL is required in production for auth-service",
    );
  });

  it("returns liveness and readiness status without leaking secrets", () => {
    const env = parseServiceEnv({ NODE_ENV: "test" });
    const controller = new HealthController(env);

    const live = controller.live();
    expect(live.status).toBe("ok");
    expect(live.service).toBe("auth-service");

    const ready = controller.ready();
    expect(ready.status).toBe("ready");
    expect(ready.service).toBe("auth-service");
    expect(ready.databaseConfigured).toBe(false);
  });
});
