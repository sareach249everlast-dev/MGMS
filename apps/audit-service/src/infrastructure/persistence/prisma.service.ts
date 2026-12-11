import { Inject, Injectable, type OnModuleDestroy } from "@nestjs/common";
import { PrismaClient } from "../../../generated/prisma/index.js";
import { SERVICE_ENV_TOKEN, type ServiceEnv } from "../../config/env.js";

/**
 * Service-owned Prisma client scoped exclusively to audit-service persistence.
 */
@Injectable()
export class AuditPrismaService implements OnModuleDestroy {
  private readonly env: ServiceEnv;
  private client: PrismaClient | null = null;

  constructor(@Inject(SERVICE_ENV_TOKEN) env: ServiceEnv) {
    this.env = env;
  }

  getClient(): PrismaClient {
    if (!this.env.DATABASE_URL) {
      throw new Error("AUDIT_DATABASE_URL is required for audit-service database operations");
    }
    if (!this.client) {
      this.client = new PrismaClient({
        datasources: {
          db: {
            url: this.env.DATABASE_URL,
          },
        },
      });
    }
    return this.client;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await this.client.$disconnect();
      this.client = null;
    }
  }
}
