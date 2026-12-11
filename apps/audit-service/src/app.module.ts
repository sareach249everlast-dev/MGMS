import { Module } from "@nestjs/common";
import { AuditService } from "./application/audit/audit.service.js";
import { parseServiceEnv, SERVICE_ENV_TOKEN } from "./config/env.js";
import { AUDIT_STORE_PORT } from "./domain/audit/audit-store.port.js";
import { HealthController } from "./health/health.controller.js";
import {
  AuditQueryController,
  InternalAuditController,
} from "./infrastructure/http/audit.controllers.js";
import { AuditRabbitMqConsumer } from "./infrastructure/messaging/audit-rabbitmq.consumer.js";
import { PrismaAuditStore } from "./infrastructure/persistence/prisma-audit.store.js";
import { AuditPrismaService } from "./infrastructure/persistence/prisma.service.js";

@Module({
  controllers: [HealthController, AuditQueryController, InternalAuditController],
  providers: [
    {
      provide: SERVICE_ENV_TOKEN,
      useFactory: () => parseServiceEnv(),
    },
    AuditPrismaService,
    PrismaAuditStore,
    {
      provide: AUDIT_STORE_PORT,
      useExisting: PrismaAuditStore,
    },
    AuditService,
    AuditRabbitMqConsumer,
  ],
  exports: [AuditService],
})
export class AppModule {}
