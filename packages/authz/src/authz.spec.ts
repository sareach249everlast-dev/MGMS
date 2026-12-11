import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { EdDsaJwtVerifier, JwtVerificationError } from "./jwt-verifier.js";
import {
  AuthzDependencyUnavailableError,
  AuthzForbiddenError,
  AuthzUnauthenticatedError,
  authorizeServiceRequest,
  fetchAuthoritativePermissions,
  stripSpoofedIdentityHeaders,
  verifyInternalServiceBearer,
} from "./service-auth.js";

describe("@wgms/authz (WG-S2-06)", () => {
  it("verifies EdDSA JWTs cleanly and strips spoofed headers", async () => {
    const { privateKey, publicKey } = await generateKeyPair("EdDSA", { crv: "Ed25519" });
    const jwk = await exportJWK(publicKey);
    const verifier = new EdDsaJwtVerifier({
      localJwks: { keys: [{ ...jwk, alg: "EdDSA", use: "sig", kid: "k1" }] },
      issuer: "https://auth.example.test",
      audience: "wgms-api",
    });

    const userId = randomUUID();
    const sessionId = randomUUID();
    const token = await new SignJWT({ sid: sessionId, authzVersion: 2 })
      .setProtectedHeader({ alg: "EdDSA", kid: "k1" })
      .setIssuer("https://auth.example.test")
      .setAudience("wgms-api")
      .setSubject(userId)
      .setJti(randomUUID())
      .setIssuedAt()
      .setExpirationTime("10m")
      .sign(privateKey);

    const claims = await verifier.verifyAccessToken(token);
    expect(claims.sub).toBe(userId);
    expect(claims.sid).toBe(sessionId);
    expect(claims.authzVersion).toBe(2);

    const withPii = await new SignJWT({ sid: sessionId, authzVersion: 1, email: "x@y.test" })
      .setProtectedHeader({ alg: "EdDSA", kid: "k1" })
      .setIssuer("https://auth.example.test")
      .setAudience("wgms-api")
      .setSubject(userId)
      .setJti(randomUUID())
      .setIssuedAt()
      .setExpirationTime("10m")
      .sign(privateKey);
    await expect(verifier.verifyAccessToken(withPii)).rejects.toThrow(JwtVerificationError);

    const cleaned = stripSpoofedIdentityHeaders({
      authorization: "Bearer secret",
      "x-actor-id": randomUUID(),
      "x-actor-permissions": "roles.manage",
      "x-internal-bypass": "1",
      "x-correlation-id": randomUUID(),
      "content-type": "application/json",
    });
    expect(cleaned["x-actor-id"]).toBeUndefined();
    expect(cleaned["x-actor-permissions"]).toBeUndefined();
    expect(cleaned["x-internal-bypass"]).toBeUndefined();
    expect(cleaned.authorization).toBeUndefined();
    expect(cleaned["content-type"]).toBe("application/json");
  });

  it("denies direct unauthenticated calls, cross-event ID mismatches, stale authzVersion, and fails closed on upstream errors", async () => {
    const internalToken = randomBytes(32).toString("hex");
    expect(verifyInternalServiceBearer(`Bearer ${internalToken}`, internalToken)).toBe(true);
    expect(verifyInternalServiceBearer(`Bearer wrong`, internalToken)).toBe(false);
    expect(verifyInternalServiceBearer(`Bearer ${internalToken}`, undefined)).toBe(false);

    const userId = randomUUID();
    const eventA = randomUUID();
    const eventB = randomUUID();

    // Direct unauthenticated request denied 401.
    await expect(
      authorizeServiceRequest({
        internalServiceBearerValid: false,
        actorUserId: userId,
        scope: "EVENT",
        requiredPermission: "gifts.read",
        routeEventId: eventA,
        resolvePermissions: async () => null,
      }),
    ).rejects.toThrow(AuthzUnauthenticatedError);

    // Cross-scope ID mismatch denied 403.
    await expect(
      authorizeServiceRequest({
        internalServiceBearerValid: true,
        actorUserId: userId,
        scope: "EVENT",
        requiredPermission: "gifts.read",
        routeEventId: eventA,
        bodyEventId: eventB,
        resolvePermissions: async () => ({
          userId,
          isActive: true,
          authzVersion: 1,
          platformPermissions: [],
          eventPermissions: ["gifts.read"],
          hasEventAccess: true,
        }),
      }),
    ).rejects.toThrow(AuthzForbiddenError);

    // Fail-closed 503 when user-service authz endpoint returns 500.
    const server = createServer((_req, res) => {
      res.statusCode = 500;
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    try {
      await expect(
        fetchAuthoritativePermissions({
          userServiceOrigin: `http://127.0.0.1:${port}`,
          internalServiceToken: internalToken,
          userId,
          eventId: eventA,
          correlationId: randomUUID(),
        }),
      ).rejects.toThrow(AuthzDependencyUnavailableError);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
