import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { resolve } from "node:path";

const authRequire = createRequire(resolve(process.cwd(), "apps/auth-service/package.json"));
const userRequire = createRequire(resolve(process.cwd(), "apps/user-service/package.json"));
const webRequire = createRequire(resolve(process.cwd(), "apps/web/package.json"));
const { PrismaClient: AuthPrismaClient } = authRequire("./generated/prisma/index.js");
const { PrismaClient: UserPrismaClient } = userRequire("./generated/prisma/index.js");
const argon2 = authRequire("argon2");
const nextBin = webRequire.resolve("next/dist/bin/next");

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

function mergeCookieJar(jar, setCookieHeaders) {
  for (const header of setCookieHeaders) {
    const firstPart = header.split(";")[0]?.trim();
    if (!firstPart) continue;
    const eqIdx = firstPart.indexOf("=");
    if (eqIdx <= 0) continue;
    const name = firstPart.slice(0, eqIdx).trim();
    const val = firstPart.slice(eqIdx + 1).trim();
    if (/max-age=0/i.test(header) || val === "") {
      jar.delete(name);
    } else {
      jar.set(name, val);
    }
  }
}

function formatCookieJar(jar) {
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

async function signIn(webOrigin, email, password) {
  const jar = new Map();
  const csrfRes = await fetch(`${webOrigin}/api/auth/csrf`);
  assert.equal(csrfRes.status, 200);
  mergeCookieJar(jar, csrfRes.headers.getSetCookie());
  const csrfJson = await csrfRes.json();
  const signInRes = await fetch(`${webOrigin}/api/auth/callback/credentials`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      cookie: formatCookieJar(jar),
    },
    body: new URLSearchParams({
      csrfToken: csrfJson.csrfToken,
      email,
      password,
      callbackUrl: "/dashboard",
      json: "true",
    }),
    redirect: "manual",
  });
  assert.ok(signInRes.status === 200 || signInRes.status === 302);
  mergeCookieJar(jar, signInRes.headers.getSetCookie());
  return jar;
}

async function main() {
  const authUrl = readRuntimeUrl("apps/auth-service", "AUTH_DATABASE_URL");
  const userUrl = readRuntimeUrl("apps/user-service", "USER_DATABASE_URL");
  const authPrisma = new AuthPrismaClient({ datasources: { db: { url: authUrl } } });
  const userPrisma = new UserPrismaClient({ datasources: { db: { url: userUrl } } });

  const adminId = randomUUID();
  const memberId = randomUUID();
  const adminEmail = `s208-admin-${adminId.slice(0, 8)}@example.test`;
  const memberEmail = `s208-member-${memberId.slice(0, 8)}@example.test`;
  const password = "VerifyS208#StrongPassword!";
  const internalToken = randomBytes(32).toString("hex");
  const authSecret = randomBytes(32).toString("hex");
  const { privateKey } = generateKeyPairSync("ed25519");
  const signingKeyPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const spawned = [];

  try {
    const adminRole = await userPrisma.role.findFirst({
      where: { scope: "PLATFORM", name: "PLATFORM_ADMIN" },
    });
    assert.ok(adminRole, "Expected seeded PLATFORM_ADMIN role");

    await userPrisma.user.createMany({
      data: [
        {
          id: adminId,
          emailNormalized: adminEmail,
          displayName: "S208 Platform Admin",
          status: "ACTIVE",
        },
        {
          id: memberId,
          emailNormalized: memberEmail,
          displayName: "S208 Standard Member",
          status: "ACTIVE",
        },
      ],
    });
    await userPrisma.userPreference.createMany({
      data: [
        {
          id: randomUUID(),
          userId: adminId,
          locale: "en",
          theme: "light",
          timezone: "Asia/Phnom_Penh",
          version: 1,
        },
        {
          id: randomUUID(),
          userId: memberId,
          locale: "km",
          theme: "dark",
          timezone: "Asia/Phnom_Penh",
          version: 1,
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
    await authPrisma.credential.createMany({
      data: [
        { id: randomUUID(), userId: adminId, passwordHash, verifiedAt: new Date(), version: 1 },
        { id: randomUUID(), userId: memberId, passwordHash, verifiedAt: new Date(), version: 1 },
      ],
    });

    const [userPort, authPort, gatewayPort, webPort] = await Promise.all([
      reservePort(),
      reservePort(),
      reservePort(),
      reservePort(),
    ]);
    const userOrigin = `http://127.0.0.1:${userPort}`;
    const authOrigin = `http://127.0.0.1:${authPort}`;
    const gatewayOrigin = `http://127.0.0.1:${gatewayPort}`;
    const webOrigin = `http://127.0.0.1:${webPort}`;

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
      },
    );
    spawned.push(authProc);
    await waitForReady(authProc, `${authOrigin}/health/ready`);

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
        JWKS_URL: `${authOrigin}/.well-known/jwks.json`,
        JWT_ISSUER: authOrigin,
        JWT_AUDIENCE: "wgms-api",
        INTERNAL_SERVICE_TOKEN: internalToken,
      },
    );
    spawned.push(gatewayProc);
    await waitForReady(gatewayProc, `${gatewayOrigin}/health/ready`);

    const webProc = startProcess(
      "web",
      resolve(process.cwd(), "apps/web"),
      process.execPath,
      [nextBin, "start", "-H", "127.0.0.1", "-p", String(webPort)],
      {
        NODE_ENV: "production",
        AUTH_SECRET: authSecret,
        AUTH_URL: webOrigin,
        AUTH_TRUST_HOST: "true",
        API_GATEWAY_URL: gatewayOrigin,
      },
    );
    spawned.push(webProc);
    await waitForReady(webProc, `${webOrigin}/api/health/ready`);

    // 1. Recovery & login screens render cleanly with no-store headers.
    for (const [path, heading] of [
      ["/login", "Forgot your password?"],
      ["/forgot-password", "Recover your account"],
      ["/reset-password", "Reset your password"],
      ["/verify-email", "Verify your email"],
    ]) {
      const res = await fetch(`${webOrigin}${path}`);
      assert.equal(res.status, 200, `Expected 200 on ${path}`);
      assert.equal(res.headers.get("cache-control"), "no-store", `Expected no-store on ${path}`);
      const html = await res.text();
      assert.ok(html.includes(heading), `Expected "${heading}" in ${path}`);
    }

    // 2. Standard member sees /settings (profile, preferences, active sessions) and is denied /admin/roles.
    const memberJar = await signIn(webOrigin, memberEmail, password);
    const settingsRes = await fetch(`${webOrigin}/settings`, {
      headers: { cookie: formatCookieJar(memberJar) },
    });
    assert.equal(settingsRes.status, 200);
    const settingsHtml = await settingsRes.text();
    assert.ok(settingsHtml.includes("Account settings") && settingsHtml.includes(memberEmail));
    assert.ok(settingsHtml.includes("Asia/Phnom_Penh") && settingsHtml.includes("End session"));
    assert.ok(!settingsHtml.includes("eyJ"), "No backend JWT in /settings SSR HTML");

    const memberRolesRes = await fetch(`${webOrigin}/admin/roles`, {
      headers: { cookie: formatCookieJar(memberJar) },
    });
    assert.equal(memberRolesRes.status, 200);
    assert.ok((await memberRolesRes.text()).includes("Access denied"));

    // 3. Platform admin sees /admin/users and /admin/roles populated from user-service.
    const adminJar = await signIn(webOrigin, adminEmail, password);
    const adminUsersRes = await fetch(`${webOrigin}/admin/users`, {
      headers: { cookie: formatCookieJar(adminJar) },
    });
    assert.equal(adminUsersRes.status, 200);
    const adminUsersHtml = await adminUsersRes.text();
    assert.ok(adminUsersHtml.includes("Create user") && adminUsersHtml.includes(memberEmail));
    assert.ok(!adminUsersHtml.includes("eyJ"), "No backend JWT in /admin/users SSR HTML");

    const adminRolesRes = await fetch(`${webOrigin}/admin/roles`, {
      headers: { cookie: formatCookieJar(adminJar) },
    });
    assert.equal(adminRolesRes.status, 200);
    const adminRolesHtml = await adminRolesRes.text();
    assert.ok(
      adminRolesHtml.includes("Role catalogue") && adminRolesHtml.includes("PLATFORM_ADMIN"),
    );
    assert.ok(!adminRolesHtml.includes("eyJ"), "No backend JWT in /admin/roles SSR HTML");

    console.log(
      "PASS [WG-S2-08 Recovery, Settings, Users & Roles SSR + Permission UI PostgreSQL verification]",
    );
  } finally {
    await Promise.allSettled(spawned.map((p) => stopProcess(p)));
    await authPrisma.session.deleteMany({ where: { userId: { in: [adminId, memberId] } } });
    await authPrisma.credential.deleteMany({ where: { userId: { in: [adminId, memberId] } } });
    await userPrisma.platformRole.deleteMany({ where: { userId: { in: [adminId, memberId] } } });
    await userPrisma.userPreference.deleteMany({ where: { userId: { in: [adminId, memberId] } } });
    await userPrisma.user.deleteMany({ where: { id: { in: [adminId, memberId] } } });
    await authPrisma.$disconnect();
    await userPrisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
