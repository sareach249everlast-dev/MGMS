# WG-S0-06 • Hosting, Network, Runtime, and Provider Compatibility Assessment

**Date:** 2026-12-10 · **Sprint:** S0 · **Owner:** Dim Sareach · **Task:** `WG-S0-06` · **Purchase executed:** None

This assessment validates provider plans, runtime compatibility, private connectivity, quotas, backup capabilities, and provisional cost assumptions across the [Design.md](Design.md#L578-L619) and [Plan.md](Plan.md#L521-L536) stack without provisioning paid resources or committing spend.

---

## 1. Runtime and Framework Compatibility Baseline

| Layer | Minimum / Supported Requirement | Compatibility Finding |
|---|---|---|
| **Node.js (Recommended pin)** | **Node.js 22 LTS (`>= 22.18.0`)** or **Node.js 24 LTS (`>= 24.11.0`)** | Vercel no longer supports Node.js 20 (EOL); Vercel supports `22.x` (Maintenance LTS to Apr 2027), `24.x`, and `26.x`. Prisma requires `>= 22.18.0` (modern ORM releases) or `>= 22.11.0` (v6), and `>= 24.11.0` on Node 24. Next.js 15/16 (`>= 20.9.0`) and NestJS 11 (`>= 20+`) both run on Node 22/24. |
| **Package manager** | `pnpm` (pinned in `packageManager` + `pnpm-lock.yaml`) | Not yet installed locally (`git`, `node`, `pnpm` absent from `PATH`); must be installed before `WG-S0-03`, `WG-S0-04`, and `WG-S1-01`. |
| **Database** | PostgreSQL 15+ (Prisma 8 RC targets PG 15–18; Prisma <=7 supports PG 9.6+) | Pin PostgreSQL 16 or 17 in local Docker and Railway managed PostgreSQL for alignment across dev/staging/prod. |

---

## 2. Provider Plan, Quota, Connectivity, and Backup Matrix

| Provider | Role in WGMS | Plan Options & Key Quotas | Network, Security & Compatibility | Backup / Recovery & Caveats |
|---|---|---|---|---|
| **Vercel** | Next.js BFF (`apps/web`) | **Hobby ($0/mo):** strictly **non-commercial** per ToS; 100 GB transfer, 1M edge requests, 4 hrs function CPU, 360 GB-hrs memory, 1 hr log retention, 1 concurrent build, 120s max function timeout.<br>**Pro ($20/seat/mo):** commercial use allowed; includes $20 usage credit, 1 TB transfer, 10M edge requests, 1-day logs, cold-start prevention, 120s max function timeout. | Server-only secrets (`AUTH_SECRET`, `API_GATEWAY_URL`) supported in Vercel project env; isolate Preview deployments from production DB/gateway. HTTPS managed automatically. | Stateless frontend/BFF; no persistent DB. **Commercial/production use requires Pro ($20/mo).** Proxied export downloads (`D12`) must stream within the 120s Vercel function limit or route safely via Gateway with fresh authorization. |
| **Railway** | Gateway + 11 NestJS services + PostgreSQL + optional broker/Redis | **Free ($0, $1 credit):** sleeps after 5–10 min, 0.5 GB RAM, 1 vCPU, 0.5 GB volume (**insufficient**).<br>**Hobby ($5/mo, $5 credit):** up to 50 services/project, 5 GB max/volume, 7-day logs.<br>**Pro ($20/mo, $20 credit):** up to 100 services/project, up to 1 TB/volume, 30-day logs, up to 42 replicas.<br>**Metered rates:** ~$20/vCPU-mo, ~$10/GB-RAM-mo, $0.15/GB-mo volume, $0.05/GB public egress. | **Private Networking:** Encrypted WireGuard mesh via `*.railway.internal` (**free** internal traffic). New environments (post Oct 2025) resolve `.railway.internal` to both IPv4 & IPv6; legacy environments are IPv6-only. Only `gateway` needs a public endpoint; all 11 domain services and PostgreSQL stay private. | **Hobby:** manual volume backups only (scheduled DB backups **not** enabled by default).<br>**Pro:** automated volume backup schedules enabled by default (Daily 6d, Weekly 27d, Monthly 89d); supports HA/PITR configurations. Hard usage cap configurable (min $10). |
| **Cloudflare** | DNS, TLS, edge WAF & basic rate limit | **Free ($0/mo):** DNS, CDN/Proxy, basic WAF, **1 custom IP-based fixed-window rate-limiting rule**. | **Full (Strict)** SSL/TLS is compatible with both Vercel and Railway automatic origin certs. Avoid *Flexible* mode (causes redirect loops). Use the single free rate-limit rule on auth ingress; enforce token/user/event limits in Gateway & services. | DNS/edge layer; Vercel officially prefers DNS-only, so verify Proxied vs DNS-only behavior on custom domains in staging (`WG-S12-01`) before launch. |
| **Google Cloud Storage (GCS)** | Private file storage (`file-service`) | **Always Free (requires billing account):** 5 GB-months standard storage (US regions only) + 100 GB/mo NA egress.<br>**Pay-as-you-go:** regional storage, Class A/B ops, ~$0.12/GiB internet egress. | Private buckets with least-privilege service account IAM. V4 signed URLs cost $0 extra to generate (max 7-day expiry) and are bearer capabilities until expiry. | Object versioning / lifecycle rules configurable for temp upload intent cleanup (`D10`/`D12`). Under **`D12`**, sensitive report exports require fresh application authorization on each download rather than unrevoked bearer links alone. |
| **Resend** | Transactional email (`notification-service`) | **Free ($0/mo):** 3,000 emails/mo, **100 emails/day hard cap**, up to 3 domains, 10 req/sec global rate limit.<br>**Pro ($20/mo):** 50,000 emails/mo ($0.90/1k overage), up to 10 domains. | Verified sending domain (SPF/DKIM/DMARC). Incoming delivery webhooks must verify HMAC/Svix signatures (`crypto.timingSafeEqual`), check timestamp replay window, return 2xx fast, and enqueue asynchronously (`D10`, `D15`). | No email archival storage; delivery states persisted in `Notification` DB. **100/day free cap** blocks large single-day invitation bursts unless throttled or upgraded to Pro ($20/mo). |
| **Sentry** | Error & performance monitoring | **Developer Free ($0/mo):** 1 user, 5,000 errors/mo, 5M spans/mo, 50 replays, 5 GB logs, 1 GB attachments, 1 uptime + 1 cron monitor. | Supports Next.js and NestJS SDKs with release tagging. Must configure `beforeSend` / scrubbing to strip guest names, phones, tokens, and gift amounts (`NFR-10`). | Free tier drops events once quota is reached (no pay-as-you-go overage). Adequate for early solo dev/staging; evaluate Team plan if volume grows. |
| **Umami** | Privacy-configured usage analytics | **Cloud Hobby ($0/mo):** 100,000 events/mo, 3 sites, 6-month retention, no API access.<br>**Cloud Pro ($20/mo)** or **Self-Hosted ($0 software)** on Railway. | Exclude sensitive query/route parameters, guest PII, and monetary amounts. | Cloud Hobby 6-month retention; self-hosting adds container RAM/DB cost on Railway. |

---

## 3. Private Networking & Service Topology Implications (`D05`, `D13`)

1. **Public vs Private Perimeter:**
   - Browser → Cloudflare DNS/TLS → Vercel Next.js BFF → Railway `gateway` (HTTPS public endpoint with BFF/service authentication and strict origin/rate limits).
   - Railway `gateway` ↔ 11 NestJS domain services ↔ PostgreSQL / broker over `*.railway.internal` private WireGuard network (**no public endpoints** on internal services or databases; **$0 internal egress**).
2. **Database Topology Input for `WG-S0-04` (`D05`):**
   - Deploying 12 separate PostgreSQL servers on Railway would multiply fixed always-on memory/CPU and backup overhead.
   - Using **one managed PostgreSQL instance/cluster per environment (staging / production)** with **separate logical databases or schemas and dedicated least-privilege PostgreSQL roles per owning service** preserves data isolation (`WG-S0-04`) while keeping Railway compute/backup costs bounded and simplifying coordinated backups.
   - **Connection budget warning:** 11 persistent/semi-persistent services + Prisma connection pools sharing one PostgreSQL server can exhaust `max_connections` if default Prisma pool sizes are left unbounded. Explicitly cap per-service pool size (`connection_limit`) and verify total pool budget in `WG-S0-04` and `WG-S12-01`.
3. **12-Service Memory Footprint Risk:**
   - Running 12 independent NestJS containers simultaneously 24/7 on Railway incurs continuous RAM charges (~$10/GB-mo). Even at a lean 128–256 MB RAM per container, 12 services + PostgreSQL + broker total ~2.0–3.5 GB RAM (~$20–$35/mo just for RAM before CPU/volumes), which exceeds Hobby's $5 credit and approaches or exceeds Pro's $20 credit.

---

## 4. Provisional Monthly Cost Assumptions (No Purchase / No Commitment)

*Figures below are planning estimates derived from published tier rates as of 2026-12-10; actual quotes and workload sizing remain pending stakeholder approval (`D13`).*

| Scenario | Vercel | Railway (12 NestJS + PG + Broker) | Cloudflare / GCS / Resend / Sentry / Umami | Estimated Monthly Total (Provisional) |
|---|---|---|---|---|
| **Local Dev / Pre-launch Testing** (non-commercial) | Hobby ($0) | Hobby ($5 base + metered RAM/CPU overage, est. ~$15–$35 if all 12 kept running; lower if scaled down when idle) | Free tiers ($0; GCS Always Free within 5 GB US / billing card required; Resend ≤100/day) | **~$5 – $40 / mo** *(depending on active Railway uptime)* |
| **Commercial Production Baseline** (single wedding / active ops) | Pro ($20/seat) | Pro ($20 base includes $20 credit + metered RAM/CPU/volume/backups, est. ~$25–$60 depending on RAM footprint & broker) | Cloudflare Free ($0) + GCS low volume (~$0–$5) + Resend Free ($0 if ≤100/day) or Pro ($20) + Sentry Free ($0) + Umami Hobby ($0) | **~$45 – $105 / mo** *(before Resend Pro if bulk invites >100/day)* |

---

## 5. Open Decisions Still Required for `D13` (`WG-S0-07` / `G0`)

`WG-S0-06` validates provider compatibility, networking, quotas, backups, and cost assumptions. The following `D13` operational targets require explicit stakeholder approval under `WG-S0-07` / `WG-S0-08` (`G0`) before procurement or `S12`:
1. **Approved monthly operating budget & cost-alert owner** (currently: no budget committed yet).
2. **Target workload & concurrency** (concurrent collectors/admins/guests, peak gift submissions/minute, dataset size) to finalize `NFR-03` and `NFR-09`.
3. **Availability SLA & wedding-day RPO/RTO** (PRD proposes RPO 24h / RTO 4h; confirm if wedding-day operations require tighter PITR/RPO and Railway Pro automated backups).
4. **Supported browser/device matrix** (`NFR-07`) and **venue network contingency assumptions**.
5. **Email batching vs Resend Pro upgrade decision** (given the 100 emails/day Free cap).
