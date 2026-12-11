import { createServer } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { parseServiceEnv } from "../../config/env.js";
import { HttpUserAccountLookupAdapter } from "./http-user-account-lookup.adapter.js";

describe("HttpUserAccountLookupAdapter (WG-S2-04 cross-service revocation lookup)", () => {
  it("queries user-service internal endpoints with bearer auth and fails closed on upstream error", async () => {
    const internalToken = randomBytes(32).toString("hex");
    const targetUserId = randomUUID();
    let mode: "active" | "disabled" | "server_error" = "active";

    const server = createServer((req, res) => {
      if (req.headers.authorization !== `Bearer ${internalToken}`) {
        res.statusCode = 404;
        res.end();
        return;
      }
      if (mode === "server_error") {
        res.statusCode = 503;
        res.end(JSON.stringify({ error: { code: "SERVICE_UNAVAILABLE" } }));
        return;
      }
      res.statusCode = 200;
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          data: {
            userId: targetUserId,
            emailNormalized: "staff@example.test",
            status: mode === "active" ? "ACTIVE" : "DISABLED",
            isActive: mode === "active",
            authzVersion: mode === "active" ? 1 : 2,
          },
        }),
      );
    });

    await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
    const port = (server.address() as AddressInfo).port;

    try {
      const env = parseServiceEnv({
        NODE_ENV: "test",
        USER_SERVICE_ORIGIN: `http://127.0.0.1:${port}`,
        INTERNAL_SERVICE_TOKEN: internalToken,
      });
      const adapter = new HttpUserAccountLookupAdapter(env);

      const foundByEmail = await adapter.findByEmailNormalized("staff@example.test");
      expect(foundByEmail).toMatchObject({
        userId: targetUserId,
        isActive: true,
        authzVersion: 1,
      });

      mode = "disabled";
      const afterDisable = await adapter.findByUserId(targetUserId);
      expect(afterDisable).toMatchObject({
        userId: targetUserId,
        isActive: false,
        authzVersion: 2,
      });

      mode = "server_error";
      await expect(adapter.findByUserId(targetUserId)).rejects.toThrow(
        "User directory lookup failed with status 503",
      );
    } finally {
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    }
  });
});
