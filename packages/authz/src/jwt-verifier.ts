import { createLocalJWKSet, createRemoteJWKSet, type JSONWebKeySet, jwtVerify } from "jose";
import { z } from "zod";

const FORBIDDEN_PII_CLAIMS = ["email", "emailNormalized", "phone", "name", "displayName"];

const verifiedClaimsSchema = z.object({
  sub: z.string().uuid(),
  iss: z.string().url(),
  aud: z.string().min(1),
  exp: z.number().int().positive(),
  iat: z.number().int().positive(),
  jti: z.string().min(1),
  sid: z.string().uuid(),
  authzVersion: z.number().int().positive(),
});

export type VerifiedAccessClaims = z.infer<typeof verifiedClaimsSchema>;

export class JwtVerificationError extends Error {
  readonly code = "UNAUTHENTICATED";

  constructor(message = "Authentication required") {
    super(message);
    this.name = "JwtVerificationError";
  }
}

export interface EdDsaJwtVerifierConfig {
  readonly jwksUrl?: string;
  readonly localJwks?: JSONWebKeySet;
  readonly issuer: string;
  readonly audience: string;
}

/**
 * Extracts a raw Bearer credential from an HTTP Authorization header.
 */
export function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (typeof authorizationHeader !== "string") return null;
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
  return match?.[1]?.trim() || null;
}

/**
 * Verifies EdDSA (Ed25519) access JWTs against an explicit remote JWKS URL or local JWK set.
 * Enforces ADR-002 issuer, audience, expiry, algorithm allowlist, and PII-free claims.
 */
export class EdDsaJwtVerifier {
  private readonly getKey:
    ReturnType<typeof createRemoteJWKSet> | ReturnType<typeof createLocalJWKSet>;
  private readonly issuer: string;
  private readonly audience: string;

  constructor(config: EdDsaJwtVerifierConfig) {
    if (config.localJwks) {
      this.getKey = createLocalJWKSet(config.localJwks);
    } else if (config.jwksUrl) {
      this.getKey = createRemoteJWKSet(new URL(config.jwksUrl));
    } else {
      throw new Error("EdDsaJwtVerifier requires either jwksUrl or localJwks");
    }
    this.issuer = config.issuer;
    this.audience = config.audience;
  }

  async verifyAccessToken(token: string, now?: Date): Promise<VerifiedAccessClaims> {
    if (typeof token !== "string" || token.trim().length === 0) {
      throw new JwtVerificationError();
    }

    let payload: Record<string, unknown>;
    try {
      const verified = await jwtVerify(token, this.getKey, {
        algorithms: ["EdDSA"],
        issuer: this.issuer,
        audience: this.audience,
        currentDate: now,
        clockTolerance: 0,
      });
      payload = verified.payload as Record<string, unknown>;
    } catch {
      throw new JwtVerificationError();
    }

    for (const forbidden of FORBIDDEN_PII_CLAIMS) {
      if (forbidden in payload) {
        throw new JwtVerificationError();
      }
    }

    const parsed = verifiedClaimsSchema.safeParse(payload);
    if (!parsed.success) {
      throw new JwtVerificationError();
    }
    return parsed.data;
  }
}
