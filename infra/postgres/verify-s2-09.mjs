import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { resolve } from "node:path";

const authRequire = createRequire(resolve(process.cwd(), "apps/auth-service/package.json"));
const userRequire = createRequire(resolve(process.cwd(), "apps/user-service/package.json"));
const auditRequire = createRequire(resolve(process.cwd(), "apps/audit-service/package.json"));
const { PrismaClient: AuthPrismaClient } = authRequire("./generated/prisma/index.js");
const { PrismaClient: UserPrismaClient } = userRequire("./generated/prisma/index.js");
const { PrismaClient: AuditPrismaClient } = auditRequire("./generated/prisma/index.js");
const argon2 = authRequire("argon2");

function readRuntimeUrl(serviceDir, key) {
  const lines = readFileSync(
    resolve(process.cwd(), serviceDir, ".env.runtime.local"),
    "utf8",
  ).split(/\r?\n/);
  const prefix = `${key}=`;
  const match = lines.find((line) => line.startsWith(prefix));
  if (!match) {
    throw new Error(`Missing ${key} in ${serviceDir}/.env.runtime.local`);
  }
  return match.slice(prefix.length).trim();
}

function reservePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        server.close(() => reject(new Error("Failed to allocate port")));
        return;
      }
      const { port } = addr;
      server.close((err) => (err ? reject(err) : resolvePort(port)));
    });
  });
}

function startProcess(name, cwd, command, args, env) {
  const tail = [];
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  const append = (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (line.trim()) {
        tail.push(line);
        if (tail.length > 25) tail.shift();
      }
    }
  };
  child.stdout?.on("data", append);
  child.stderr?.on("data", append);
  return { name, child, tail };
}

async function waitForReady(proc, url) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (proc.child.exitCode !== null) {
      throw new Error(
        `${proc.name} exited early (${proc.child.exitCode}):\n${proc.tail.join("\n")}`,
      );
    }
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2_000) });
      if (res.status === 200) return;
    } catch {
      // Retry until ready
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${proc.name}:\n${proc.tail.join("\n")}`);
}

async function stopProcess(proc) {
  if (!proc || proc.child.exitCode !== null) return;
  await new Promise((resolveStop) => {
    const timer = setTimeout(() => {
      try {
        proc.child.kill("SIGKILL");
      } catch {
        // Ignore
      }
      resolveStop();
    }, 3_000);
    proc.child.once("exit", () => {
      clearTimeout(timer);
      resolveStop();
    });
    try {
      proc.child.kill("SIGTERM");
    } catch {
      clearTimeout(timer);
      resolveStop();
    }
  });
}

async function waitForAuditEntries(auditPrisma, correlationIds, expectedCount) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const entries = await auditPrisma.auditEntry.findMany({
      where: { correlationId: { in: correlationIds } },
    });
    if (entries.length >= expectedCount) {
      return entries;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  const actual = await auditPrisma.auditEntry.findMany({
    where: { correlationId: { in: correlationIds } },
  });
  throw new Error(
    `Timed out waiting for ${expectedCount} AuditEntry rows (found ${actual.length}: ${actual.map((e) => e.action).join(", ")})`,
  );
}

async function main() {
  const brokerUrl = process.env.BROKER_URL;
  assert.ok(brokerUrl, "BROKER_URL env var is required for WG-S2-09 RabbitMQ verification");

  const authUrl = readRuntimeUrl("apps/auth-service", "AUTH_DATABASE_URL");
  const userUrl = readRuntimeUrl("apps/user-service", "USER_DATABASE_URL");
  const auditUrl = readRuntimeUrl("apps/audit-service", "AUDIT_DATABASE_URL");
  const authPrisma = new AuthPrismaClient({ datasources: { db: { url: authUrl } } });
  const userPrisma = new UserPrismaClient({ datasources: { db: { url: userUrl } } });
  const auditPrisma = new AuditPrismaClient({ datasources: { db: { url: auditUrl } } });

  const adminId = randomUUID();
  const targetUserId = randomUUID();
  const adminEmail = `s209-admin-${adminId.slice(0, 8)}@example.test`;
  const targetEmail = `s209-target-${targetUserId.slice(0, 8)}@example.test`;
  const password = "VerifyS209#StrongPassword!";
  const wrongPassword = "WrongS209#Password!";
  const internalToken = randomBytes(32).toString("hex");
  const { privateKey } = generateKeyPairSync("ed25519");
  const signingKeyPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const queueName = `wgms.audit.s209.${randomUUID().slice(0, 8)}`;
  let createdRoleId = null;
  const spawned = [];

  try {
    const adminRole = await userPrisma.role.findFirst({
      where: { scope: "PLATFORM", name: "PLATFORM_ADMIN" },
    });
    assert.ok(adminRole, "Expected PLATFORM_ADMIN role");

    await userPrisma.user.createMany({
      data: [
        {
          id: adminId,
          emailNormalized: adminEmail,
          displayName: "S209 Platform Admin",
          status: "ACTIVE",
        },
        {
          id: targetUserId,
          emailNormalized: targetEmail,
          displayName: "S209 Target User",
          status: "ACTIVE",
        },
      ],
    });
    await userPrisma.platformRole.create({
      data: { id: randomUUID(), userId: adminId, roleId: adminRole.id },
    });

    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65_536,
      timeCost: 3,
      parallelism: 1,
    });
    await authPrisma.credential.create({
      data: { id: randomUUID(), userId: adminId, passwordHash, verifiedAt: new Date(), version: 1 },
    });

    const [userPort, authPort, auditPort, gatewayPort] = await Promise.all([
      reservePort(),
      reservePort(),
      reservePort(),
      reservePort(),
    ]);
    const userOrigin = `http://127.0.0.1:${userPort}`;
    const authOrigin = `http://127.0.0.1:${authPort}`;
    const auditOrigin = `http://127.0.0.1:${auditPort}`;
    const gatewayOrigin = `http://127.0.0.1:${gatewayPort}`;

    const userProc = startProcess(
      "user-service",
      resolve(process.cwd(), "apps/user-service"),
      process.execPath,
      [resolve(process.cwd(), "apps/user-service/dist/main.js")],
      {
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: String(userPort),
        SERVICE_NAME: "user-service",
        LOG_LEVEL: "warn",
        USER_DATABASE_URL: userUrl,
        INTERNAL_SERVICE_TOKEN: internalToken,
        BROKER_URL: brokerUrl,
        OUTBOX_RELAY_INTERVAL_MS: "150",
      },
    );
    spawned.push(userProc);
    await waitForReady(userProc, `${userOrigin}/health/ready`);

    const authProc = startProcess(
      "auth-service",
      resolve(process.cwd(), "apps/auth-service"),
      process.execPath,
      [resolve(process.cwd(), "apps/auth-service/dist/main.js")],
      {
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: String(authPort),
        SERVICE_NAME: "auth-service",
        LOG_LEVEL: "warn",
        AUTH_DATABASE_URL: authUrl,
        USER_SERVICE_ORIGIN: userOrigin,
        INTERNAL_SERVICE_TOKEN: internalToken,
        JWT_ISSUER: authOrigin,
        JWT_AUDIENCE: "wgms-api",
        JWT_SIGNING_PRIVATE_KEY_PEM: signingKeyPem,
        BROKER_URL: brokerUrl,
        OUTBOX_RELAY_INTERVAL_MS: "150",
      },
    );
    spawned.push(authProc);
    await waitForReady(authProc, `${authOrigin}/health/ready`);

    const auditProc = startProcess(
      "audit-service",
      resolve(process.cwd(), "apps/audit-service"),
      process.execPath,
      [resolve(process.cwd(), "apps/audit-service/dist/main.js")],
      {
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: String(auditPort),
        SERVICE_NAME: "audit-service",
        LOG_LEVEL: "warn",
        AUDIT_DATABASE_URL: auditUrl,
        USER_SERVICE_ORIGIN: userOrigin,
        INTERNAL_SERVICE_TOKEN: internalToken,
        BROKER_URL: brokerUrl,
        AUDIT_SERVICE_QUEUE: queueName,
      },
    );
    spawned.push(auditProc);
    await waitForReady(auditProc, `${auditOrigin}/health/ready`);

    const gatewayProc = startProcess(
      "gateway",
      resolve(process.cwd(), "apps/gateway"),
      process.execPath,
      [resolve(process.cwd(), "apps/gateway/dist/main.js")],
      {
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: String(gatewayPort),
        SERVICE_NAME: "gateway",
        LOG_LEVEL: "warn",
        AUTH_SERVICE_ORIGIN: authOrigin,
        USER_SERVICE_ORIGIN: userOrigin,
        AUDIT_SERVICE_ORIGIN: auditOrigin,
        JWKS_URL: `${authOrigin}/.well-known/jwks.json`,
        JWT_ISSUER: authOrigin,
        JWT_AUDIENCE: "wgms-api",
        INTERNAL_SERVICE_TOKEN: internalToken,
      },
    );
    spawned.push(gatewayProc);
    await waitForReady(gatewayProc, `${gatewayOrigin}/health/ready`);

    const corrBadLogin = randomUUID();
    const corrGoodLogin = randomUUID();
    const corrCreateRole = randomUUID();
    const corrGrantRole = randomUUID();
    const corrLogout = randomUUID();

    // 1. Trigger failed login + successful login -> auth-service outbox.
    const badRes = await fetch(`${gatewayOrigin}/api/v1/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-correlation-id": corrBadLogin },
      body: JSON.stringify({ email: adminEmail, password: wrongPassword }),
    });
    assert.equal(badRes.status, 401);

    const goodRes = await fetch(`${gatewayOrigin}/api/v1/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-correlation-id": corrGoodLogin },
      body: JSON.stringify({ email: adminEmail, password }),
    });
    assert.equal(goodRes.status, 200);
    const loginBody = await goodRes.json();
    const accessToken = loginBody.data.accessToken;

    // 2. Trigger RBAC role creation & platform role assignment -> user-service outbox.
    const roleRes = await fetch(`${gatewayOrigin}/api/v1/roles`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
        "x-correlation-id": corrCreateRole,
      },
      body: JSON.stringify({
        scope: "PLATFORM",
        name: `S209_AUDITED_${randomUUID().slice(0, 6).toUpperCase()}`,
        description: "S209 audited role",
        permissionCodes: ["users.manage"],
      }),
    });
    assert.equal(roleRes.status, 201);
    const createdRole = await roleRes.json();
    createdRoleId = createdRole.data.id;

    const grantRes = await fetch(`${gatewayOrigin}/api/v1/users/${targetUserId}/platform-roles`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
        "x-correlation-id": corrGrantRole,
      },
      body: JSON.stringify({ roleId: createdRole.data.id }),
    });
    assert.equal(grantRes.status, 201);

    // 3. Query platform audit logs through gateway before logging out (audit.read.platform).
    const correlations = [corrBadLogin, corrGoodLogin, corrCreateRole, corrGrantRole];
    const entries = await waitForAuditEntries(auditPrisma, correlations, 4);
    const actions = new Set(entries.map((e) => e.action));
    assert.ok(actions.has("auth.login_failed"), "Expected auth.login_failed AuditEntry");
    assert.ok(actions.has("auth.login_succeeded"), "Expected auth.login_succeeded AuditEntry");
    assert.ok(actions.has("rbac.role_created"), "Expected rbac.role_created AuditEntry");
    assert.ok(
      actions.has("rbac.platform_role_assigned"),
      "Expected rbac.platform_role_assigned AuditEntry",
    );

    const serializedEntries = JSON.stringify(entries);
    for (const secret of [password, wrongPassword, adminEmail, targetEmail, accessToken]) {
      assert.equal(
        serializedEntries.includes(secret),
        false,
        `Secret/PII leaked in AuditEntry: ${secret}`,
      );
    }

    const queryRes = await fetch(`${gatewayOrigin}/api/v1/admin/audit-logs?limit=25`, {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    assert.equal(queryRes.status, 200);
    const queryJson = await queryRes.json();
    assert.ok(
      queryJson.data.some((row) => row.correlationId === corrGrantRole),
      "Expected platform audit query to return relayed permission event",
    );

    // 4. Trigger logout -> auth.logout persisted.
    const logoutRes = await fetch(`${gatewayOrigin}/api/v1/auth/logout`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
        "x-correlation-id": corrLogout,
      },
      body: JSON.stringify({}),
    });
    assert.equal(logoutRes.status, 200);
    await waitForAuditEntries(auditPrisma, [corrLogout], 1);

    console.log(
      "PASS [WG-S2-09 Auth + RBAC Outbox -> RabbitMQ -> AuditEntry + Inbox + Redaction + Gateway Query]",
    );
  } finally {
    await Promise.allSettled(spawned.map((p) => stopProcess(p)));
    await authPrisma.outboxEvent.deleteMany({});
    await authPrisma.session.deleteMany({ where: { userId: { in: [adminId, targetUserId] } } });
    await authPrisma.credential.deleteMany({ where: { userId: { in: [adminId, targetUserId] } } });
    await userPrisma.outboxEvent.deleteMany({});
    await userPrisma.platformRole.deleteMany({
      where: { userId: { in: [adminId, targetUserId] } },
    });
    if (createdRoleId) {
      await userPrisma.role.deleteMany({ where: { id: createdRoleId } });
    }
    await userPrisma.user.deleteMany({ where: { id: { in: [adminId, targetUserId] } } });
    await authPrisma.$disconnect();
    await userPrisma.$disconnect();
    await auditPrisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
