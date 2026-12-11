import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import {
  createPrismaOutboxRelayAdapter,
  OutboxRelayRunner,
  RabbitMqDomainPublisher,
} from "@wgms/observability";
import { SERVICE_ENV_TOKEN, type ServiceEnv } from "../../config/env.js";
import { UserPrismaService } from "./prisma.service.js";

/**
 * Relays committed user and RBAC OutboxEvent rows to RabbitMQ when BROKER_URL is configured.
 */
@Injectable()
export class UserOutboxRelay implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(UserOutboxRelay.name);
  private relay: OutboxRelayRunner | null = null;

  constructor(
    @Inject(SERVICE_ENV_TOKEN) private readonly env: ServiceEnv,
    @Inject(UserPrismaService) private readonly prisma: UserPrismaService,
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
        this.logger.warn("User outbox relay iteration failed; will retry on backoff");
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
}
