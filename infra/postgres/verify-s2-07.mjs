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

async function main() {
  const authUrl = readRuntimeUrl("apps/auth-service", "AUTH_DATABASE_URL");
  const userUrl = readRuntimeUrl("apps/user-service", "USER_DATABASE_URL");
  const authPrisma = new AuthPrismaClient({ datasources: { db: { url: authUrl } } });
  const userPrisma = new UserPrismaClient({ datasources: { db: { url: userUrl } } });

  const userId = randomUUID();
  const email = `s207-user-${userId.slice(0, 8)}@example.test`;
  const password = "VerifyS207#StrongPassword!";
  const internalToken = randomBytes(32).toString("hex");
  const authSecret = randomBytes(32).toString("hex");
  const { privateKey } = generateKeyPairSync("ed25519");
  const signingKeyPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

  const spawned = [];

  try {
    await userPrisma.user.create({
      data: {
        id: userId,
        emailNormalized: email,
        displayName: "S207 BFF User",
        status: "ACTIVE",
      },
    });

    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65_536,
      timeCost: 3,
      parallelism: 1,
    });

    await authPrisma.credential.create({
      data: {
        id: randomUUID(),
        userId,
        passwordHash,
        verifiedAt: new Date(),
        version: 1,
      },
    });

    const userPort = await reservePort();
    const authPort = await reservePort();
    const gatewayPort = await reservePort();
    const webPort = await reservePort();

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

    // 1. Unauthenticated /dashboard must redirect safely to /login?callbackUrl=...
    const unauthDash = await fetch(`${webOrigin}/dashboard`, { redirect: "manual" });
    assert.equal(unauthDash.status, 307);
    const redirectLocation = unauthDash.headers.get("location") ?? "";
    assert.ok(
      redirectLocation.includes("/login") && redirectLocation.includes("callbackUrl=%2Fdashboard"),
      `Unexpected redirect location: ${redirectLocation}`,
    );

    // 2. Unauthenticated /api/bff/me must deny with 401.
    const unauthMe = await fetch(`${webOrigin}/api/bff/me`);
    assert.equal(unauthMe.status, 401);

    // 3. Auth.js CSRF + Credentials sign-in issues HttpOnly session cookie.
    const jar = new Map();
    const csrfRes = await fetch(`${webOrigin}/api/auth/csrf`);
    assert.equal(csrfRes.status, 200);
    mergeCookieJar(jar, csrfRes.headers.getSetCookie());
    const csrfJson = await csrfRes.json();
    assert.ok(typeof csrfJson.csrfToken === "string" && csrfJson.csrfToken.length > 10);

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
    assert.ok(
      signInRes.status === 200 || signInRes.status === 302,
      `Expected 200/302 on credentials sign-in, got ${signInRes.status}`,
    );
    const authCookies = signInRes.headers.getSetCookie();
    assert.ok(
      authCookies.some((c) => c.includes("authjs.session-token=") && /httponly/i.test(c)),
      "Expected HttpOnly authjs.session-token cookie",
    );
    mergeCookieJar(jar, authCookies);

    // 4. Client /api/auth/session exposes ONLY safe UI identity (zero JWT/refresh/bffSessionId).
    const sessionRes = await fetch(`${webOrigin}/api/auth/session`, {
      headers: { cookie: formatCookieJar(jar) },
    });
    assert.equal(sessionRes.status, 200);
    const sessionText = await sessionRes.text();
    assert.ok(!sessionText.includes("accessToken"), "accessToken leaked in /api/auth/session");
    assert.ok(!sessionText.includes("refreshToken"), "refreshToken leaked in /api/auth/session");
    assert.ok(!sessionText.includes("bffSessionId"), "bffSessionId leaked in /api/auth/session");
    assert.ok(!sessionText.includes("eyJ"), "JWT leaked in /api/auth/session");
    const sessionJson = JSON.parse(sessionText);
    assert.equal(sessionJson?.user?.id, userId);
    assert.equal(sessionJson?.user?.name, "S207 BFF User");

    // 5. Protected /dashboard and /api/bff/me render/succeed cleanly; /admin/users shows access denied without users.manage.
    const authedDash = await fetch(`${webOrigin}/dashboard`, {
      headers: { cookie: formatCookieJar(jar) },
      redirect: "manual",
    });
    assert.equal(authedDash.status, 200);
    const dashHtml = await authedDash.text();
    assert.ok(dashHtml.includes("S207 BFF User"), "Expected user display name in shell");
    assert.ok(!dashHtml.includes("eyJ"), "Backend JWT leaked in SSR HTML");

    const bffMeRes = await fetch(`${webOrigin}/api/bff/me`, {
      headers: { cookie: formatCookieJar(jar) },
    });
    assert.equal(bffMeRes.status, 200);
    const bffMeJson = await bffMeRes.json();
    assert.equal(bffMeJson?.data?.user?.id, userId);

    const nonAdminUsersPage = await fetch(`${webOrigin}/admin/users`, {
      headers: { cookie: formatCookieJar(jar) },
      redirect: "manual",
    });
    assert.equal(nonAdminUsersPage.status, 200);
    assert.ok((await nonAdminUsersPage.text()).includes("Access denied"));

    // 6. Cross-origin CSRF logout rejected 403; same-origin logout revokes backend session and clears cookie.
    const csrfLogout = await fetch(`${webOrigin}/api/bff/logout`, {
      method: "POST",
      headers: {
        origin: "https://attacker.example",
        cookie: formatCookieJar(jar),
      },
    });
    assert.equal(csrfLogout.status, 403);

    const validLogout = await fetch(`${webOrigin}/api/bff/logout`, {
      method: "POST",
      headers: {
        origin: webOrigin,
        cookie: formatCookieJar(jar),
      },
    });
    assert.equal(validLogout.status, 200);

    const postLogoutDash = await fetch(`${webOrigin}/dashboard`, {
      headers: { cookie: formatCookieJar(jar) },
      redirect: "manual",
    });
    assert.equal(postLogoutDash.status, 307);

    console.log(
      "PASS [WG-S2-07 Auth.js BFF + HttpOnly cookie + CSRF + Protected Shell PostgreSQL E2E verification]",
    );
  } finally {
    await Promise.allSettled(spawned.map((p) => stopProcess(p)));
    await authPrisma.session.deleteMany({ where: { userId } });
    await authPrisma.credential.deleteMany({ where: { userId } });
    await userPrisma.user.deleteMany({ where: { id: userId } });
    await authPrisma.$disconnect();
    await userPrisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
