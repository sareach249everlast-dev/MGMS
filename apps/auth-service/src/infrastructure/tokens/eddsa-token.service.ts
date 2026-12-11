import { Inject, Injectable } from "@nestjs/common";
import { createPrivateKey, createPublicKey, type KeyObject, randomUUID } from "node:crypto";
import {
  calculateJwkThumbprint,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  jwtVerify,
  type KeyLike,
  SignJWT,
} from "jose";
import { z } from "zod";
import { SERVICE_ENV_TOKEN, type ServiceEnv } from "../../config/env.js";
import type {
  AccessTokenIssuerPort,
  SignAccessTokenInput,
} from "../../domain/sessions/session-store.port.js";
import {
  type AccessTokenClaims,
  InvalidAccessTokenError,
  type JwksDocument,
  type PublicJwk,
} from "../../domain/sessions/session.entity.js";

const FORBIDDEN_PII_CLAIMS = ["email", "emailNormalized", "phone", "name", "displayName"];

const accessClaimsSchema = z.object({
  sub: z.string().uuid(),
  iss: z.string().url(),
  aud: z.string().min(1),
  exp: z.number().int().positive(),
  iat: z.number().int().positive(),
  jti: z.string().min(1),
  sid: z.string().uuid(),
  authzVersion: z.number().int().positive(),
});

interface SigningKeyMaterial {
  readonly activePrivateKey: KeyLike;
  readonly activeKid: string;
  readonly jwks: JwksDocument;
}

function normalizePem(pem: string): string {
  return pem.includes("\\n") ? pem.replace(/\\n/g, "\n") : pem;
}

async function toPublicJwk(publicKey: KeyLike): Promise<PublicJwk> {
  const exported = await exportJWK(publicKey);
  if (exported.kty !== "OKP" || exported.crv !== "Ed25519" || typeof exported.x !== "string") {
    throw new Error("Configured signing key is not a valid Ed25519 key");
  }
  const kid = await calculateJwkThumbprint({ kty: "OKP", crv: "Ed25519", x: exported.x }, "sha256");
  return {
    kty: "OKP",
    crv: "Ed25519",
    alg: "EdDSA",
    use: "sig",
    kid,
    x: exported.x,
  };
}

/**
 * EdDSA (Ed25519) JWT issuer, verifier, and JWKS publisher implementing ADR-002.
 */
@Injectable()
export class EdDsaTokenService implements AccessTokenIssuerPort {
  private keyMaterialPromise?: Promise<SigningKeyMaterial>;

  constructor(@Inject(SERVICE_ENV_TOKEN) private readonly env: ServiceEnv) {}

  async signAccessToken(input: SignAccessTokenInput): Promise<string> {
    const { activePrivateKey, activeKid } = await this.getKeyMaterial();
    const nowSeconds = Math.floor((input.now ?? new Date()).getTime() / 1000);

    return new SignJWT({
      sid: input.sid,
      authzVersion: input.authzVersion,
    })
      .setProtectedHeader({
        alg: "EdDSA",
        kid: activeKid,
        typ: "JWT",
      })
      .setIssuer(this.env.JWT_ISSUER)
      .setAudience(this.env.JWT_AUDIENCE)
      .setSubject(input.sub)
      .setJti(randomUUID())
      .setIssuedAt(nowSeconds)
      .setExpirationTime(nowSeconds + input.ttlSeconds)
      .sign(activePrivateKey);
  }

  async verifyAccessToken(token: string, now?: Date): Promise<AccessTokenClaims> {
    if (typeof token !== "string" || token.trim().length === 0) {
      throw new InvalidAccessTokenError();
    }

    const { jwks } = await this.getKeyMaterial();
    const keySet = createLocalJWKSet({
      keys: jwks.keys.map((key) => ({ ...key })),
    });

    let payload: Record<string, unknown>;
    try {
      const verified = await jwtVerify(token, keySet, {
        algorithms: ["EdDSA"],
        issuer: this.env.JWT_ISSUER,
        audience: this.env.JWT_AUDIENCE,
        currentDate: now,
        clockTolerance: 0,
      });
      payload = verified.payload as Record<string, unknown>;
    } catch {
      throw new InvalidAccessTokenError();
    }

    for (const forbidden of FORBIDDEN_PII_CLAIMS) {
      if (forbidden in payload) {
        throw new InvalidAccessTokenError();
      }
    }

    const parsed = accessClaimsSchema.safeParse(payload);
    if (!parsed.success) {
      throw new InvalidAccessTokenError();
    }

    return parsed.data;
  }

  async getJwks(): Promise<JwksDocument> {
    const { jwks } = await this.getKeyMaterial();
    return jwks;
  }

  private getKeyMaterial(): Promise<SigningKeyMaterial> {
    if (!this.keyMaterialPromise) {
      this.keyMaterialPromise = this.initializeKeys();
    }
    return this.keyMaterialPromise;
  }

  private async initializeKeys(): Promise<SigningKeyMaterial> {
    let activePrivateKey: KeyLike;
    let activePublicKey: KeyLike;

    if (this.env.JWT_SIGNING_PRIVATE_KEY_PEM) {
      try {
        const privateKeyObj = createPrivateKey({
          key: normalizePem(this.env.JWT_SIGNING_PRIVATE_KEY_PEM),
          format: "pem",
        });
        activePrivateKey = privateKeyObj;
        activePublicKey = createPublicKey(privateKeyObj);
      } catch {
        throw new Error("Invalid Ed25519 JWT_SIGNING_PRIVATE_KEY_PEM configuration");
      }
    } else if (this.env.NODE_ENV !== "production") {
      const generated = await generateKeyPair("EdDSA", { crv: "Ed25519" });
      activePrivateKey = generated.privateKey;
      activePublicKey = generated.publicKey;
    } else {
      throw new Error("JWT_SIGNING_PRIVATE_KEY_PEM is required in production");
    }

    const activeJwk = await toPublicJwk(activePublicKey);
    const keys: PublicJwk[] = [activeJwk];

    if (this.env.JWT_PREVIOUS_PUBLIC_KEY_PEM) {
      let previousPublicKey: KeyObject;
      try {
        previousPublicKey = createPublicKey({
          key: normalizePem(this.env.JWT_PREVIOUS_PUBLIC_KEY_PEM),
          format: "pem",
        });
      } catch {
        throw new Error("Invalid Ed25519 JWT_PREVIOUS_PUBLIC_KEY_PEM configuration");
      }
      const previousJwk = await toPublicJwk(previousPublicKey);
      if (previousJwk.kid !== activeJwk.kid) {
        keys.push(previousJwk);
      }
    }

    return {
      activePrivateKey,
      activeKid: activeJwk.kid,
      jwks: { keys },
    };
  }
}
