# Wedding Gift Management System (WGMS)

Private, authenticated wedding event, guest, invitation, gift collection, verification, correction, reporting, and administration platform.

## Prerequisites

- **Git**: `2.x` (`git --version`)
- **Node.js**: `>= 22.18.0` LTS (tested on `v26.15.0`)
- **pnpm**: `12.28.0` (`>= 12.0.0`)
- **Docker**: Docker Desktop / Engine (used from `WG-S1-03` onward)

> **Windows PowerShell note:** If PowerShell execution policy blocks `pnpm.ps1`, invoke `pnpm.cmd` instead (or use Git Bash).

## Getting Started

1. Install dependencies using the committed lockfile:

   ```bash
   pnpm install --frozen-lockfile
   ```

2. Copy environment placeholders (never commit `.env` or real secrets):

   ```bash
   cp .env.example .env
   ```

3. Run workspace verification checks:

   ```bash
   pnpm run lint
   pnpm run typecheck
   pnpm run format:check
   pnpm run build
   pnpm run test
   ```

## Local PostgreSQL and RabbitMQ

From the repository root, copy `.env.example` to `.env` if you have not already
created it. Set `LOCAL_POSTGRES_PASSWORD` and `LOCAL_RABBITMQ_PASSWORD` to
distinct random local values before the first startup. Set the password in
`BROKER_URL` to the URL-encoded RabbitMQ password. If a port is occupied,
change the corresponding `LOCAL_*_PORT` and update the host port in the
matching application URLs.

```sh
docker compose config --quiet
docker compose up -d --wait --wait-timeout 120
docker compose ps
docker compose exec -T postgres psql -U postgres -d postgres -c "SELECT 1"
docker compose exec -T rabbitmq rabbitmq-diagnostics -q check_port_connectivity
docker compose down
```

The ports bind to loopback. Use synthetic data only. Normal teardown preserves
the named volumes, including their initialized credentials, for the next
startup. Changing a bootstrap password in `.env` alone does not rotate an
existing volume's credentials. Reserve the PostgreSQL administrator for local
bootstrap. Service roles, databases and Prisma migrations are tracked in
`WG-S1-04`.

## Repository Structure

- `AGENT.md`: AI coding collaborator rules, architectural guardrails, and approval boundaries.
- `Docs/`: Approved baselines (`PROJECT_PROPOSAL.md`, `PRD.md`, `Design.md`, `Plan.md`, `Task.md`), readiness log (`WG-S0-01-readiness.md`), provider compatibility (`WG-S0-06-provider-compatibility.md`), and ADRs (`Docs/architecture/ADR-001`–`003`).
- `apps/`: Web BFF (`web`), API gateway (`gateway`), and domain microservices (scaffolded in `WG-S1-02`).
- `packages/`: Shared workspace packages (`typescript-config`, `eslint-config`, and upcoming `contracts`, `api-client`, `validation`, `ui`, `observability`).
