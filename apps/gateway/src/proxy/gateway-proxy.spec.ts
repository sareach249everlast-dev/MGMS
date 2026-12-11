import { generateKeyPairSync, type KeyObject, randomUUID, sign } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { verifyInternalServiceBearer } from "@wgms/authz";
import { AppModule } from "../app.module.js";

const INTERNAL_TOKEN = "wgms-test-internal-service-token-32chars-minimum";
const ADMIN_USER_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_USER_ID = "22222222-2222-4222-8222-222222222222";
const PLATFORM_READER_ID = "33333333-3333-4333-8333-333333333333";
const EVENT_A_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EVENT_B_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function signEdDsaJwt(
  payload: Record<string, unknown>,
  privateKey: KeyObject,
  kid = "test-ed25519-1",
): string {
  const headerB64 = Buffer.from(JSON.stringify({ alg: "EdDSA", typ: "JWT", kid })).toString(
    "base64url",
  );
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signingInput = `${headerB64}.${payloadB64}`;
  const sigB64 = sign(null, Buffer.from(signingInput, "utf8"), privateKey).toString("base64url");
  return `${signingInput}.${sigB64}`;
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : undefined;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function listenHttpServer(server: Server): Promise<string> {
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Unexpected server address");
  }
  return `http://127.0.0.1:${address.port}`;
}

async function closeHttpServer(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

describe("GatewayProxy perimeter authorization and service boundary", () => {
  const originalEnv = { ...process.env };
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const publicJwk = {
    ...(publicKey.export({ format: "jwk" }) as Record<string, unknown>),
    kid: "test-ed25519-1",
    alg: "EdDSA",
    use: "sig",
  };

  let authServer: Server;
  let userServer: Server;
  let auditServer: Server;
  let authOrigin = "";
  let userOrigin = "";
  let auditOrigin = "";
  let gatewayApp: INestApplication;
  let gatewayOrigin = "";

  const activeSessions = new Set<string>();
  const userState = new Map<
    string,
    {
      isActive: boolean;
      authzVersion: number;
      platformPermissions: string[];
      eventPermissionsByEvent: Record<string, string[]>;
    }
  >();
  const capturedUpstreamUserRequests: Array<{
    path: string;
    headers: IncomingMessage["headers"];
  }> = [];
  const capturedUpstreamAuthRequests: Array<{
    path: string;
    headers: IncomingMessage["headers"];
  }> = [];
  const capturedUpstreamAuditRequests: Array<{
    path: string;
    headers: IncomingMessage["headers"];
  }> = [];
  let simulateUserServiceOutage = false;

  beforeAll(async () => {
    authServer = createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      capturedUpstreamAuthRequests.push({ path: url.pathname, headers: req.headers });

      if (req.method === "GET" && url.pathname === "/.well-known/jwks.json") {
        sendJson(res, 200, { keys: [publicJwk] });
        return;
      }

      if (req.method === "GET" && url.pathname === "/internal/sessions/verify") {
        if (!verifyInternalServiceBearer(req.headers.authorization, INTERNAL_TOKEN)) {
          sendJson(res, 404, { error: { code: "NOT_FOUND", message: "Resource not found" } });
          return;
        }
        const rawToken =
          typeof req.headers["x-access-token"] === "string" ? req.headers["x-access-token"] : "";
        const payloadPart = rawToken.split(".")[1] ?? "";
        const claims = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8")) as {
          sid?: string;
        };
        if (!claims.sid || !activeSessions.has(claims.sid)) {
          sendJson(res, 401, { error: { code: "UNAUTHENTICATED", message: "Session revoked" } });
          return;
        }
        sendJson(res, 200, { data: { valid: true } });
        return;
      }

      if (req.method === "POST" && url.pathname === "/auth/login") {
        await readJsonBody(req);
        sendJson(res, 200, { data: { ok: true }, correlationId: randomUUID() });
        return;
      }

      if (req.method === "POST" && url.pathname === "/auth/logout") {
        const auth = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
        const token = auth.replace(/^Bearer\s+/i, "");
        if (token.includes(".")) {
          const payloadSegment = token.split(".")[1] ?? "";
          const claims = JSON.parse(Buffer.from(payloadSegment, "base64url").toString("utf8")) as {
            sid?: string;
          };
          if (claims.sid) activeSessions.delete(claims.sid);
        }
        sendJson(res, 200, { data: { loggedOut: true }, correlationId: randomUUID() });
        return;
      }

      if (req.method === "GET" && url.pathname === "/auth/sessions") {
        sendJson(res, 200, { data: { items: [] }, correlationId: randomUUID() });
        return;
      }

      sendJson(res, 404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    userServer = createServer(async (req, res) => {
      if (simulateUserServiceOutage) {
        res.destroy();
        return;
      }

      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      capturedUpstreamUserRequests.push({ path: url.pathname, headers: req.headers });

      if (!verifyInternalServiceBearer(req.headers.authorization, INTERNAL_TOKEN)) {
        sendJson(res, 401, {
          error: { code: "UNAUTHENTICATED", message: "Authentication required" },
        });
        return;
      }

      const permMatch = /^\/internal\/users\/([^/]+)\/permissions$/.exec(url.pathname);
      if (req.method === "GET" && permMatch) {
        const userId = decodeURIComponent(permMatch[1] ?? "");
        const eventId = url.searchParams.get("eventId");
        const state = userState.get(userId);
        if (!state) {
          sendJson(res, 404, { error: { code: "NOT_FOUND", message: "User not found" } });
          return;
        }
        const eventPermissions = eventId ? (state.eventPermissionsByEvent[eventId] ?? []) : [];
        sendJson(res, 200, {
          data: {
            userId,
            isActive: state.isActive,
            authzVersion: state.authzVersion,
            platformPermissions: state.platformPermissions,
            eventPermissions,
            hasEventAccess: eventPermissions.length > 0,
          },
        });
        return;
      }

      const actorId =
        typeof req.headers["x-actor-id"] === "string" ? req.headers["x-actor-id"] : "";
      if (url.pathname === "/me") {
        sendJson(res, 200, { data: { id: actorId }, correlationId: randomUUID() });
        return;
      }

      if (url.pathname === "/users") {
        sendJson(res, 200, { data: { items: [] }, correlationId: randomUUID() });
        return;
      }

      const assignMatch = /^\/events\/([^/]+)\/assignments$/.exec(url.pathname);
      if (assignMatch) {
        if (req.method === "POST") {
          await readJsonBody(req);
          sendJson(res, 201, {
            data: { eventId: assignMatch[1], created: true },
            correlationId: randomUUID(),
          });
          return;
        }
        sendJson(res, 200, {
          data: { eventId: assignMatch[1], items: [] },
          correlationId: randomUUID(),
        });
        return;
      }

      sendJson(res, 404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    auditServer = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      capturedUpstreamAuditRequests.push({ path: url.pathname, headers: req.headers });

      if (!verifyInternalServiceBearer(req.headers.authorization, INTERNAL_TOKEN)) {
        sendJson(res, 404, { error: { code: "NOT_FOUND", message: "Resource not found" } });
        return;
      }

      if (req.method === "GET" && url.pathname === "/admin/audit-logs") {
        sendJson(res, 200, {
          data: [{ id: randomUUID(), action: "user.role_assigned", eventId: null }],
          meta: { nextCursor: null, hasMore: false },
          correlationId: randomUUID(),
        });
        return;
      }

      const eventAuditMatch = /^\/events\/([^/]+)\/audit-logs$/.exec(url.pathname);
      if (req.method === "GET" && eventAuditMatch) {
        sendJson(res, 200, {
          data: [{ id: randomUUID(), action: "auth.login_succeeded", eventId: eventAuditMatch[1] }],
          meta: { nextCursor: null, hasMore: false },
          correlationId: randomUUID(),
        });
        return;
      }

      sendJson(res, 404, { error: { code: "NOT_FOUND", message: "Not found" } });
    });

    authOrigin = await listenHttpServer(authServer);
    userOrigin = await listenHttpServer(userServer);
    auditOrigin = await listenHttpServer(auditServer);

    process.env.NODE_ENV = "test";
    process.env.AUTH_SERVICE_ORIGIN = authOrigin;
    process.env.USER_SERVICE_ORIGIN = userOrigin;
    process.env.AUDIT_SERVICE_ORIGIN = auditOrigin;
    process.env.JWKS_URL = `${authOrigin}/.well-known/jwks.json`;
    process.env.JWT_ISSUER = authOrigin;
    process.env.JWT_AUDIENCE = "wgms-api";
    process.env.INTERNAL_SERVICE_TOKEN = INTERNAL_TOKEN;

    gatewayApp = await NestFactory.create(AppModule, { logger: false });
    await gatewayApp.listen(0, "127.0.0.1");
    gatewayOrigin = await gatewayApp.getUrl();
    if (gatewayOrigin.includes("[::1]")) {
      gatewayOrigin = gatewayOrigin.replace("[::1]", "127.0.0.1");
    }
  });

  afterAll(async () => {
    await gatewayApp.close();
    await closeHttpServer(authServer);
    await closeHttpServer(userServer);
    await closeHttpServer(auditServer);
    process.env = originalEnv;
  });

  beforeEach(() => {
    simulateUserServiceOutage = false;
    activeSessions.clear();
    userState.clear();
    capturedUpstreamUserRequests.length = 0;
    capturedUpstreamAuthRequests.length = 0;
    capturedUpstreamAuditRequests.length = 0;

    userState.set(ADMIN_USER_ID, {
      isActive: true,
      authzVersion: 1,
      platformPermissions: ["users.manage", "roles.read", "roles.manage", "audit.read.platform"],
      eventPermissionsByEvent: {
        [EVENT_A_ID]: ["staff.manage", "events.read"],
      },
    });

    userState.set(MEMBER_USER_ID, {
      isActive: true,
      authzVersion: 1,
      platformPermissions: [],
      eventPermissionsByEvent: {
        [EVENT_A_ID]: ["staff.manage", "events.read", "audit.read.event"],
      },
    });

    userState.set(PLATFORM_READER_ID, {
      isActive: true,
      authzVersion: 1,
      platformPermissions: ["users.manage", "roles.read"],
      eventPermissionsByEvent: {},
    });
  });

  function issueToken(
    sub: string,
    overrides: Partial<{
      sid: string;
      aud: string;
      iss: string;
      exp: number;
      authzVersion: number;
      email: string;
    }> = {},
  ): { token: string; sid: string } {
    const sid = overrides.sid ?? randomUUID();
    activeSessions.add(sid);
    const now = Math.floor(Date.now() / 1000);
    const payload: Record<string, unknown> = {
      sub,
      iss: overrides.iss ?? authOrigin,
      aud: overrides.aud ?? "wgms-api",
      iat: now - 5,
      exp: overrides.exp ?? now + 600,
      jti: randomUUID(),
      sid,
      authzVersion: overrides.authzVersion ?? 1,
    };
    if (overrides.email) {
      payload.email = overrides.email;
    }
    return { token: signEdDsaJwt(payload, privateKey), sid };
  }

  it("denies unauthenticated requests, spoofed identity headers, and direct user-service access", async () => {
    const unauthPaths = [
      "/api/v1/me",
      "/api/v1/users",
      `/api/v1/events/${EVENT_A_ID}/assignments`,
      `/api/v1/events/${EVENT_A_ID}/gifts`,
    ];

    for (const path of unauthPaths) {
      const response = await fetch(`${gatewayOrigin}${path}`, {
        headers: {
          "x-actor-id": ADMIN_USER_ID,
          "x-actor-permissions": JSON.stringify(["users.manage"]),
          "x-internal-service": "spoof",
        },
      });
      expect(response.status).toBe(401);
    }

    // Direct access to user-service without INTERNAL_SERVICE_TOKEN is denied.
    const directRes = await fetch(`${userOrigin}/users`, {
      headers: {
        "x-actor-id": ADMIN_USER_ID,
        "x-actor-permissions": JSON.stringify(["users.manage"]),
      },
    });
    expect(directRes.status).toBe(401);
  });

  it("conceals internal endpoints behind 404 without hitting upstream services", async () => {
    const { token } = issueToken(ADMIN_USER_ID);
    const paths = [
      "/api/v1/internal/sessions/verify",
      `/api/v1/internal/users/${ADMIN_USER_ID}/permissions`,
      "/api/v1//internal/users",
    ];

    for (const path of paths) {
      const res = await fetch(`${gatewayOrigin}${path}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.status).toBe(404);
    }
    expect(capturedUpstreamAuthRequests).toHaveLength(0);
    expect(capturedUpstreamUserRequests).toHaveLength(0);
  });

  it("rejects expired, wrong-audience, forged, and PII-bearing JWTs", async () => {
    const { privateKey: foreignKey } = generateKeyPairSync("ed25519");
    const now = Math.floor(Date.now() / 1000);

    const badTokens = [
      issueToken(ADMIN_USER_ID, { exp: now - 30 }).token,
      issueToken(ADMIN_USER_ID, { aud: "wrong-audience" }).token,
      issueToken(ADMIN_USER_ID, { email: "leak@example.com" }).token,
      signEdDsaJwt(
        {
          sub: ADMIN_USER_ID,
          iss: authOrigin,
          aud: "wgms-api",
          iat: now - 5,
          exp: now + 600,
          jti: randomUUID(),
          sid: randomUUID(),
          authzVersion: 1,
        },
        foreignKey,
      ),
    ];

    for (const token of badTokens) {
      const res = await fetch(`${gatewayOrigin}/api/v1/me`, {
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.status).toBe(401);
    }
  });

  it("allows public POST auth login, strips spoof headers, and protects /auth/sessions", async () => {
    const loginRes = await fetch(`${gatewayOrigin}/api/v1/auth/login`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-actor-id": ADMIN_USER_ID,
        "x-internal-caller": "evil",
      },
      body: JSON.stringify({ email: "user@example.com", password: "SecretPassword123!" }),
    });
    expect(loginRes.status).toBe(200);
    expect(capturedUpstreamAuthRequests[0]?.headers["x-actor-id"]).toBeUndefined();
    expect(capturedUpstreamAuthRequests[0]?.headers["x-internal-caller"]).toBeUndefined();

    const unauthSessions = await fetch(`${gatewayOrigin}/api/v1/auth/sessions`);
    expect(unauthSessions.status).toBe(401);

    const { token } = issueToken(MEMBER_USER_ID);
    const authSessions = await fetch(`${gatewayOrigin}/api/v1/auth/sessions`, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(authSessions.status).toBe(200);
  });

  it("strips spoofed identity headers and blocks non-admin users from platform routes", async () => {
    const { token, sid } = issueToken(MEMBER_USER_ID);

    const meRes = await fetch(`${gatewayOrigin}/api/v1/me`, {
      headers: {
        authorization: `Bearer ${token}`,
        "x-actor-id": ADMIN_USER_ID,
        "x-session-id": "ffffffff-ffff-4fff-8fff-ffffffffffff",
        "x-actor-permissions": JSON.stringify(["users.manage"]),
        "x-internal-admin": "true",
      },
    });
    expect(meRes.status).toBe(200);
    const mePayload = (await meRes.json()) as { data: { id: string } };
    expect(mePayload.data.id).toBe(MEMBER_USER_ID);

    const forwarded = capturedUpstreamUserRequests.find((entry) => entry.path === "/me");
    expect(forwarded?.headers["x-actor-id"]).toBe(MEMBER_USER_ID);
    expect(forwarded?.headers["x-session-id"]).toBe(sid);
    expect(forwarded?.headers["x-actor-permissions"]).toBeUndefined();
    expect(forwarded?.headers["x-internal-admin"]).toBeUndefined();
    expect(forwarded?.headers.authorization).toBe(`Bearer ${INTERNAL_TOKEN}`);

    const usersRes = await fetch(`${gatewayOrigin}/api/v1/users`, {
      headers: {
        authorization: `Bearer ${token}`,
        "x-actor-id": ADMIN_USER_ID,
        "x-actor-permissions": JSON.stringify(["users.manage"]),
      },
    });
    expect(usersRes.status).toBe(403);
  });

  it("enforces event scope isolation, D03 boundary, and cross-scope body/query ID mismatches", async () => {
    const { token: memberToken } = issueToken(MEMBER_USER_ID);
    const { token: platformToken } = issueToken(PLATFORM_READER_ID);

    const allowedRead = await fetch(`${gatewayOrigin}/api/v1/events/${EVENT_A_ID}/assignments`, {
      headers: { authorization: `Bearer ${memberToken}` },
    });
    expect(allowedRead.status).toBe(200);

    const crossEventRead = await fetch(`${gatewayOrigin}/api/v1/events/${EVENT_B_ID}/assignments`, {
      headers: { authorization: `Bearer ${memberToken}` },
    });
    expect(crossEventRead.status).toBe(403);

    // Unimplemented downstream event route still returns 403 for unassigned event, 404 when authorized.
    const crossEventGifts = await fetch(`${gatewayOrigin}/api/v1/events/${EVENT_B_ID}/gifts`, {
      headers: { authorization: `Bearer ${memberToken}` },
    });
    expect(crossEventGifts.status).toBe(403);

    const allowedEventGifts = await fetch(`${gatewayOrigin}/api/v1/events/${EVENT_A_ID}/gifts`, {
      headers: { authorization: `Bearer ${memberToken}` },
    });
    expect(allowedEventGifts.status).toBe(404);

    // Cross-scope ID mismatch in body or query is denied with 403.
    const mismatchBody = await fetch(`${gatewayOrigin}/api/v1/events/${EVENT_A_ID}/assignments`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${memberToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ eventId: EVENT_B_ID, roleCode: "EVENT_STAFF" }),
    });
    expect(mismatchBody.status).toBe(403);

    const mismatchScopeBody = await fetch(
      `${gatewayOrigin}/api/v1/events/${EVENT_A_ID}/assignments`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${memberToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ eventIdScope: EVENT_B_ID, roleCode: "EVENT_STAFF" }),
      },
    );
    expect(mismatchScopeBody.status).toBe(403);

    const mismatchQuery = await fetch(
      `${gatewayOrigin}/api/v1/events/${EVENT_A_ID}/assignments?eventId=${EVENT_B_ID}`,
      {
        headers: { authorization: `Bearer ${memberToken}` },
      },
    );
    expect(mismatchQuery.status).toBe(403);

    // D03: platform roles do not implicitly grant event access.
    const platformOnEvent = await fetch(
      `${gatewayOrigin}/api/v1/events/${EVENT_A_ID}/assignments`,
      {
        headers: { authorization: `Bearer ${platformToken}` },
      },
    );
    expect(platformOnEvent.status).toBe(403);
  });

  it("denies requests immediately after logout, deactivation, or authzVersion bump", async () => {
    const { token: memberToken } = issueToken(MEMBER_USER_ID);
    expect(
      (
        await fetch(`${gatewayOrigin}/api/v1/me`, {
          headers: { authorization: `Bearer ${memberToken}` },
        })
      ).status,
    ).toBe(200);

    const logoutRes = await fetch(`${gatewayOrigin}/api/v1/auth/logout`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${memberToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(logoutRes.status).toBe(200);

    const afterLogout = await fetch(`${gatewayOrigin}/api/v1/me`, {
      headers: { authorization: `Bearer ${memberToken}` },
    });
    expect(afterLogout.status).toBe(401);

    // Deactivation check
    const { token: secondToken } = issueToken(MEMBER_USER_ID);
    const state = userState.get(MEMBER_USER_ID);
    if (!state) {
      throw new Error("Expected seeded member state");
    }
    state.isActive = false;
    const afterDeactivate = await fetch(`${gatewayOrigin}/api/v1/me`, {
      headers: { authorization: `Bearer ${secondToken}` },
    });
    expect(afterDeactivate.status).toBe(401);

    // Stale authzVersion check
    state.isActive = true;
    state.authzVersion = 2;
    const afterVersionBump = await fetch(`${gatewayOrigin}/api/v1/me`, {
      headers: { authorization: `Bearer ${secondToken}` },
    });
    expect(afterVersionBump.status).toBe(401);
  });

  it("fails closed with 503 when upstream user-service is unreachable", async () => {
    const { token } = issueToken(MEMBER_USER_ID);
    simulateUserServiceOutage = true;

    const res = await fetch(`${gatewayOrigin}/api/v1/me`, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(503);
  });

  it("enforces D03 boundaries on platform and event audit log gateway routes", async () => {
    const { token: adminToken } = issueToken(ADMIN_USER_ID);
    const { token: memberToken } = issueToken(MEMBER_USER_ID);

    const memberPlatformAudit = await fetch(`${gatewayOrigin}/api/v1/admin/audit-logs`, {
      headers: { authorization: `Bearer ${memberToken}` },
    });
    expect(memberPlatformAudit.status).toBe(403);

    const adminPlatformAudit = await fetch(`${gatewayOrigin}/api/v1/admin/audit-logs`, {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(adminPlatformAudit.status).toBe(200);

    const memberEventAAudit = await fetch(
      `${gatewayOrigin}/api/v1/events/${EVENT_A_ID}/audit-logs`,
      {
        headers: { authorization: `Bearer ${memberToken}` },
      },
    );
    expect(memberEventAAudit.status).toBe(200);

    const memberEventBAudit = await fetch(
      `${gatewayOrigin}/api/v1/events/${EVENT_B_ID}/audit-logs`,
      {
        headers: { authorization: `Bearer ${memberToken}` },
      },
    );
    expect(memberEventBAudit.status).toBe(403);

    const adminEventAAudit = await fetch(
      `${gatewayOrigin}/api/v1/events/${EVENT_A_ID}/audit-logs`,
      {
        headers: { authorization: `Bearer ${adminToken}` },
      },
    );
    expect(adminEventAAudit.status).toBe(403);
    expect(capturedUpstreamAuditRequests.map((entry) => entry.path)).toEqual([
      "/admin/audit-logs",
      `/events/${EVENT_A_ID}/audit-logs`,
    ]);
  });
});
