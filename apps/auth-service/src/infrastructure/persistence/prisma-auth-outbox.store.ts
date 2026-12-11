import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { EVENT_SCHEMA_VERSION, type DomainEventType } from "@wgms/contracts";
import {
  createPrismaOutboxRelayAdapter,
  OutboxRelayRunner,
  RabbitMqDomainPublisher,
  redactSensitiveData,
} from "@wgms/observability";
import type { Prisma } from "../../../generated/prisma/index.js";
import { SERVICE_ENV_TOKEN, type ServiceEnv } from "../../config/env.js";
import type {
  AuthAuditOutboxPort,
  RecordAuthAuditEventInput,
} from "../../domain/audit/auth-audit-outbox.port.js";
import { AuthPrismaService } from "./prisma.service.js";

/**
 * Persists redacted security audit outbox records in auth-service DB and
 * relays unpublished events to RabbitMQ when BROKER_URL is configured.
 */
@Injectable()
export class PrismaAuthOutboxStore implements AuthAuditOutboxPort, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaAuthOutboxStore.name);
  private relay: OutboxRelayRunner | null = null;

  constructor(
    @Inject(SERVICE_ENV_TOKEN) private readonly env: ServiceEnv,
    @Inject(AuthPrismaService) private readonly prisma: AuthPrismaService,
  ) {}

  onModuleInit(): void {
    if (!this.env.BROKER_URL || !this.env.DATABASE_URL) {
      return;
    }
    const adapter = createPrismaOutboxRelayAdapter(() => this.prisma.getClient());
    const publisher = new RabbitMqDomainPublisher(this.env.BROKER_URL);
    this.relay = new OutboxRelayRunner(adapter, publisher, {
      pollIntervalMs: this.env.OUTBOX_RELAY_INTERVAL_MS,
      onError: () => {
        this.logger.warn("Auth outbox relay iteration failed; will retry on backoff");
      },
    });
    this.relay.start();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.relay) {
      await this.relay.stop();
      this.relay = null;
    }
  }

  async recordEvent(input: RecordAuthAuditEventInput): Promise<void> {
    const occurredAt = input.occurredAt ?? new Date();
    const safeChanges = redactSensitiveData(input.changes, { redactPii: true });
    const payloadJson = redactSensitiveData(
      {
        actorId: input.actorId,
        action: input.eventType,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        safeChangeJson: safeChanges,
      },
      { redactPii: true },
    ) as Prisma.InputJsonValue;

    await this.prisma.getClient().outboxEvent.create({
      data: {
        id: randomUUID(),
        eventId: randomUUID(),
        aggregateId: input.aggregateId,
        aggregateVersion: input.aggregateVersion ?? 1,
        eventType: input.eventType as DomainEventType,
        schemaVersion: EVENT_SCHEMA_VERSION,
        eventIdScope: null,
        correlationId: input.correlationId,
        payloadJson,
        occurredAt,
      },
    });

    if (this.relay) {
      void this.relay.flushOnce().catch(() => undefined);
    }
  }
}
