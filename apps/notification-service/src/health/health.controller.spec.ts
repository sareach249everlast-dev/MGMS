import { parseServiceEnv } from "../config/env.js";
import { HealthController } from "./health.controller.js";

describe("notification-service health and env", () => {
  it("parses default environment safely", () => {
    const env = parseServiceEnv({ NODE_ENV: "test" });
    expect(env.SERVICE_NAME).toBe("notification-service");
    expect(env.PORT).toBe(4009);
  });

  it("requires DATABASE_URL in production", () => {
    expect(() => parseServiceEnv({ NODE_ENV: "production" })).toThrow(
      "DATABASE_URL is required in production for notification-service",
    );
  });

  it("returns liveness and readiness status without leaking secrets", () => {
    const env = parseServiceEnv({ NODE_ENV: "test" });
    const controller = new HealthController(env);

    const live = controller.live();
    expect(live.status).toBe("ok");
    expect(live.service).toBe("notification-service");

    const ready = controller.ready();
    expect(ready.status).toBe("ready");
    expect(ready.service).toBe("notification-service");
    expect(ready.databaseConfigured).toBe(false);
  });
});
