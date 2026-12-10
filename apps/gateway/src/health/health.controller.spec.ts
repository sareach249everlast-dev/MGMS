import { parseServiceEnv } from "../config/env.js";
import { HealthController } from "./health.controller.js";

describe("gateway health and env", () => {
  it("parses default environment safely", () => {
    const env = parseServiceEnv({ NODE_ENV: "test" });
    expect(env.SERVICE_NAME).toBe("gateway");
    expect(env.PORT).toBe(4000);
  });

  it("returns liveness and readiness status without leaking secrets", () => {
    const env = parseServiceEnv({ NODE_ENV: "test" });
    const controller = new HealthController(env);

    const live = controller.live();
    expect(live.status).toBe("ok");
    expect(live.service).toBe("gateway");

    const ready = controller.ready();
    expect(ready.status).toBe("ready");
    expect(ready.service).toBe("gateway");
    expect("databaseConfigured" in ready).toBe(false);
  });
});
