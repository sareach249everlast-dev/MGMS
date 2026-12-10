# ADR-001: Service-Owned PostgreSQL Isolation and Prisma Migration Topology (`WG-S0-04` / `D05`)

**Date:** 2026-12-10 · **Status:** Approved at Gate `G0` (`WG-S0-08`, 2026-12-10 — Dim Sareach) · **Owner:** Dim Sareach

## Context

`Design.md` §§2–5 and `AGENT.md` §§6, 10 require each persistent domain service to own its own Prisma schema, migration history, credentials, and data without cross-service SQL joins, cross-DB foreign keys, or shared write credentials. Under `D05` and `WG-S0-06`, running 10+ separate managed PostgreSQL instances on Railway would multiply always-on RAM/CPU and backup overhead, whereas running a single PostgreSQL cluster per environment without strict database/role isolation would violate service boundaries.

## Decision (Verified by `WG-S0-04` Spike)

1. **Logical Database Isolation per Persistent Service on One Managed Cluster per Environment:**
   - Provision one PostgreSQL 16+ instance per environment (local Docker, staging, production) hosting **separate logical databases** per persistent service (e.g., `wgms_gift_db`, `wgms_collection_db`, etc.) with `REVOKE ALL ON DATABASE ... FROM PUBLIC` and `REVOKE ALL ON SCHEMA public FROM PUBLIC`.
2. **Split Migration vs Runtime Roles (Least Privilege):**
   - Each owning service receives a dedicated **migrator role** (`<svc>_migrator`, `NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`) that owns its database/schema and executes `prisma migrate deploy` in controlled migration jobs (never on every replica startup).
   - Each owning service receives a separate **runtime role** (`<svc>_app`, `NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`) granted `CONNECT` + `USAGE` + `SELECT, INSERT, UPDATE, DELETE` on tables and `USAGE, SELECT` on sequences only—no DDL (`CREATE`/`ALTER`/`DROP` denied).
3. **Prisma Development Migration Workflow with `NOCREATEDB`:**
   - Verified finding: `prisma migrate dev` fails with `P3014` (`permission denied to create database`) when run as a `NOCREATEDB` migrator role unless a pre-provisioned service shadow DB (`shadowDatabaseUrl`) is configured or migrations are generated via `prisma migrate diff --from-empty --to-schema-datamodel ... --script` / shadow-assisted dev and applied via `prisma migrate deploy`.
4. **Separate Generated Prisma Clients & Connection Pool Budgets:**
   - Each persistent service configures an isolated generated client `output` path so monorepo builds never collide.
   - Each runtime `DATABASE_URL` specifies an explicit `connection_limit` (e.g., `connection_limit=5`) sized against PostgreSQL `max_connections` across all services.
5. **Toolchain Findings (`Node v26.15.0` / `pnpm v12.28.0` / `Prisma v6.19.3`):**
   - Verified compatibility of `Node.js v26.15.0` + `Prisma 6.19.3` + `pg 8.16.0` on Windows + PostgreSQL 16 (`public.ecr.aws/docker/library/postgres:16-alpine`).
   - In `pnpm v12`, build script allowlisting uses `allowBuilds` in `pnpm-workspace.yaml` (not `pnpm.onlyBuiltDependencies` in `package.json`).

## Verification Evidence (`WG-S0-04`, 2026-12-10)

Executed against disposable container `wgms-s0-04-pg` (`postgres:16-alpine`, `127.0.0.1:5439`, synthetic test roles only) from scratch workspace `wg-s0-04-spike`:

- `prisma migrate deploy` applied `20261210_init_gift` as `gift_migrator` on `wgms_gift_db` and `20261210_init_collection` as `collection_migrator` on `wgms_collection_db` (exit `0`).
- `prisma generate` generated isolated clients (`generated/gift-client` and `generated/collection-client`) on `Node v26.15.0` (exit `0`).
- `node verify.mjs` (exit `0`) verified:
  - `collection_app` wrote `CollectionSession` + `CollectorAssignment` to `wgms_collection_db`.
  - `gift_app` wrote `Gift` + `GiftRevision` (`Decimal(20,4)`) and aggregated separate exact currency totals (`USD=150.00`, `KHR=200000`).
  - `gift_app` connecting to `wgms_collection_db` failed with PostgreSQL `42501 permission denied for database "wgms_collection_db"`.
  - `collection_app` connecting to `wgms_gift_db` failed with PostgreSQL `42501 permission denied for database "wgms_gift_db"`.
  - `gift_migrator` connecting to `wgms_collection_db` failed with PostgreSQL `42501 permission denied for database "wgms_collection_db"`.
  - `gift_app` attempting `CREATE TABLE` in `wgms_gift_db` failed with `P2010` (DDL denied).
  - `collection_app` attempting `DROP TABLE` in `wgms_collection_db` failed with `P2010` (DDL denied).
- Disposable container `wgms-s0-04-pg` was removed after verification (`docker rm -f wgms-s0-04-pg`, exit `0`).

## Consequences and Residual Risks

- Single-cluster outage affects multiple logical databases; mitigated by Railway Pro automated volume backups, coordinated restore/event replay procedures (`S12`), and strict per-service `connection_limit` enforcement.
- Formal `G0` approval of this ADR occurs under `WG-S0-08`.
