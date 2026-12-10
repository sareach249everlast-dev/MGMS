# ADR-002: Auth.js BFF Session, NestJS EdDSA JWT Lifecycle, and Revocation (`WG-S0-03` / `D04`)

**Date:** 2026-12-10 · **Status:** Approved at Gate `G0` (`WG-S0-08`, 2026-12-10 — Dim Sareach; `10m` access / `7d` refresh TTLs confirmed) · **Owner:** Dim Sareach

## Context

`AGENT.md` §11 and `Design.md` §7 require Auth.js to manage browser sessions while the NestJS `auth-service` alone issues backend API tokens. Under `D04`, WGMS must prevent browser-side exposure of backend access/refresh tokens, eliminate concurrent refresh races, detect refresh token reuse, and bound privilege windows after account disablement or role revocation.

## Decision (Verified by `WG-S0-03` Spike)

1. **Opaque Server-Side BFF Session Pattern:**
   - Auth.js (`@auth/core` / `next-auth` v5) issues an encrypted `HttpOnly`, `SameSite=Lax` (`Secure` in production) browser session cookie containing only minimal identity (`sub`, `name`) and an opaque `bffSessionId`.
   - The `session()` callback explicitly exposes only `{ user: { id, name }, expires }` to browser/client calls—**never** `accessToken`, `refreshToken`, or `bffSessionId`.
   - Backend `{ sid, accessToken, refreshToken, accessExpiresAtMs }` live exclusively in a **server-side BFF token store** keyed by `bffSessionId` (in production on Vercel serverless BFF, this must use a shared server-side store such as encrypted Redis/KV or BFF DB rather than per-instance process memory).
2. **NestJS `auth-service` EdDSA (`Ed25519`) JWT & JWKS:**
   - `auth-service` signs short-lived access JWTs with `EdDSA` (`Ed25519`) and publishes public keys at `/.well-known/jwks.json`.
   - Claims are limited to `{ sub, iss, aud, exp, iat, jti, sid, authzVersion }`—no PII (email, phone, name).
   - Gateway and domain services validate algorithm (`EdDSA`), signature via JWKS, `iss`, `aud`, and `exp`.
3. **Proposed Lifetimes & Atomic Refresh Rotation (`D04`, for `G0` confirmation):**
   - **Access token TTL:** `10 minutes` (`600s`, within `AGENT.md` §11 `5–15 min` range).
   - **Refresh token:** opaque random secret hashed (`SHA-256`) at `auth-service`, tied to `(sid, familyId, generation)` (proposed `7 days` / idle timeout subject to `G0`).
   - **Serialized BFF refresh:** concurrent expired requests for the same `bffSessionId` share one in-flight refresh promise so parallel SSR/API requests do not race token rotation.
   - **Reuse detection:** presenting an already-rotated or mismatched refresh token immediately revokes the entire refresh family and session (`sid`) and returns `401`.
4. **Revocation Latency & Fail-Closed Sensitive Checks:**
   - Sensitive operations (`gifts.verify`, export downloads, role/permission changes, event archive/reopen) query current account/session/permission and `authzVersion` synchronously and **fail closed (`503`)** if the authorization check is unavailable (**0s privilege window** after user disablement or permission revocation).
   - Logout immediately deletes the BFF token entry and revokes `sid` + refresh family at `auth-service`.
5. **Password Hashing & Cross-Service Auth:**
   - Verified `argon2@0.44.0` (`Argon2id`, `memoryCost: 65536` / 64 MiB, `timeCost: 3`, `parallelism: 1`) on `Node v26.15.0` at `136ms` per hash.
   - Note for Docker builds (`WG-S0-06`): `argon2` native prebuilds/build tools require `allowBuilds` in `pnpm-workspace.yaml` and Debian-slim or C++ build tooling fallback if Alpine musl prebuilds are unavailable.

## Verification Evidence (`WG-S0-03`, 2026-12-10)

Executed against real NestJS 11 (`@nestjs/core@11`, `jose`, `argon2@0.44.0`) + `@auth/core@0.41.3` in scratch workspace `wg-s0-03-spike` on `Node v26.15.0` and `TypeScript 5.9.3`:

- `pnpm.cmd run typecheck` (`tsc --noEmit`, `strict: true`): exit `0`.
- `pnpm.cmd test` (`tsx spike-test.ts`): exit `0`, all assertions passed:
  - `Argon2id` benchmark (`64 MiB`, `t=3`, `p=1`): `136ms`; wrong password rejected cleanly.
  - Auth.js login set `HttpOnly` `authjs.session-token`; `/api/auth/session` JSON contained zero `accessToken`, `refreshToken`, `bffSessionId`, or `eyJ` JWT strings.
  - Authorized BFF call returned `200`; forged JWT directly against NestJS returned `401`.
  - Expired access token (`2s` test TTL) returned `401` directly at NestJS; 3 concurrent BFF requests triggered exactly `1` serialized `/auth/refresh` and all 3 returned `200`.
  - Replaying generation-1 refresh token returned `401 REFRESH_TOKEN_REUSE_DETECTED` and revoked generation-2 (`401`).
  - Simulated authz unavailability during sensitive `POST .../gifts/verify` returned `503` (fail-closed).
  - User disablement blocked `POST .../gifts/verify` immediately (`401`) despite a `10-minute` access token TTL.

## Consequences and Follow-up

- Production BFF deployment (`S2`) must use a shared server-side BFF token store (never in-memory `Map`) to support serverless concurrency on Vercel.
- Formal confirmation of `10m` access TTL, refresh TTL, and `0s` sensitive-action revocation policy (`D04`) occurs at `WG-S0-08` (`G0`).
