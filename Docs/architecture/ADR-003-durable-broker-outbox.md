# ADR-003: Durable Message Broker and Transactional Outbox/Inbox (`WG-S0-05` / `D06`)

**Date:** 2026-12-10 · **Status:** Approved at Gate `G0` (`WG-S0-08`, 2026-12-10 — Dim Sareach) · **Owner:** Dim Sareach

## Context

`Design.md` §§8–9 and `AGENT.md` §13 require synchronous REST for authoritative financial commands and asynchronous at-least-once event delivery for projections, notifications, and audit logs. Under `D06`, WGMS must select a durable transport compatible with Railway private networking and solo-developer operations (`20 hours/week`), and prove crash recovery, duplicate delivery handling, bounded retries, dead-letter handling, and authoritative reconciliation.

## Options Evaluated

| Option | Fit for WGMS (`D06`, `WG-S0-06`) | Decision |
|---|---|---|
| **RabbitMQ (AMQP 0-9-1)** + Postgres Outbox/Inbox | Native publisher confirms, durable topic exchanges, persistent queues, explicit `ack`/`nack`, dead-letter exchanges (DLX), modest RAM (~150–250 MB) on Railway private mesh. | **Selected** |
| NATS JetStream | Low RAM (~30–80 MB) and durable streams, but less standard NestJS/DLX operational tooling for solo dev. | Fallback alternative (contract-compatible behind Outbox/Inbox) |
| Redis + BullMQ | Useful for background job queues (e.g., report export rendering), but `AGENT.md` §13 prohibits Redis as financial truth and in-memory-first semantics have larger crash-window exposure. | Optional job-queue adjunct only, not primary domain event broker |
| Apache Kafka / Redpanda | High RAM/CPU and operational complexity for modest wedding-event throughput. | Rejected for initial release |

## Decision (Verified by `WG-S0-05` Spike)

1. **Durable Broker Selection:** Use **RabbitMQ (AMQP 0-9-1)** over Railway private network (`*.railway.internal`) with durable topic exchange (`wgms.domain.events`), persistent messages (`persistent: true`), publisher confirms (`waitForConfirms`), durable consumer queues, and Dead-Letter Exchanges (`wgms.domain.dlx` → `*.dlq`).
2. **Routing Key Convention:** Use dot-delimited lowercase routing keys (e.g., `gift.verified`, `gift.correction_approved`) bound with AMQP topic wildcards (`gift.#`)—verified in spike after catching that non-dotted names like `GiftVerified` do not match `Gift*` in AMQP topic exchanges.
3. **Authoritative Durability via Outbox & Inbox:**
   - Producers (`gift-service`, etc.) write `OutboxEvent` in the **same PostgreSQL transaction** as the authoritative aggregate/revision change.
   - Outbox relay uses bounded `lease_until` + `attempt_count` + backoff, confirms broker receipt, and marks `published_at`.
   - Consumers (`reporting-service`, `audit-service`, `notification-service`) insert `(consumer, event_id)` into `InboxEvent` (`ON CONFLICT DO NOTHING`) inside the **same PostgreSQL transaction** as projection mutations.
4. **Out-of-Order & Bounded Retry Rules:**
   - Reporting projections apply conditional version guards (`WHERE aggregate_version < EXCLUDED.aggregate_version`) so older snapshots cannot overwrite newer approved states.
   - Consumers retry transient failures up to a bounded max attempts (`3` in spike, with delayed backoff in production) before rejecting without requeue to DLQ.
   - Notification/email consumers must **never** blindly resend external email on replay without checking delivery-attempt deduplication (`AT-09`).

## Verification Evidence (`WG-S0-05`, 2026-12-10)

Executed against disposable `postgres:16-alpine` (`wgms-s0-05-pg`, `127.0.0.1:5440`) and `rabbitmq:3-alpine` (`wgms-s0-05-rmq`, `127.0.0.1:5679`) using `amqplib@0.10.x` and `pg@8.16.x` on `Node v26.15.0` (`wg-s0-05-spike`, `pnpm.cmd test`, exit `0`):

- **Crash-after-publish + duplicate delivery:** Simulated relay crash *after* RabbitMQ publisher confirm and *before* `OutboxEvent.published_at` update; relay recovered and re-published; consumer `InboxEvent` ignored the duplicate (`1` ignored) without double-counting.
- **Out-of-order version protection:** Delivered synthetic stale `v1` (`USD 150.00`) after `v2` (`USD 160.00`); version guard preserved `USD 160.0000`.
- **Bounded retries + DLQ:** Simulated 2 transient consumer failures on `KHR 200000` (succeeded on attempt 3) and 3 permanent failures on a poison message (routed to `wgms.reporting.gifts.dlq` and recorded in `dead_letter_records`).
- **Authoritative reconciliation:** `wgms_gift_db` latest verified revisions matched `wgms_report_db` `gift_projections` (`USD=160.0000`, `KHR=200000.0000`).
- Disposable containers removed after verification (`docker rm -f wgms-s0-05-pg wgms-s0-05-rmq`, exit `0`).

## Residual Risks

- RabbitMQ adds an always-on container + volume on Railway (`~$3–$5/mo` RAM/volume impact per `WG-S0-06`); monitor outbox age, queue depth, and DLQ counts and document replay runbooks in `S7`/`S12`.
- Formal `G0` approval occurs under `WG-S0-08`.
