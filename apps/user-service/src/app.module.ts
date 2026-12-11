import { Module } from "@nestjs/common";
import { UserManagementService } from "./application/users/user-management.service.js";
import { parseServiceEnv, SERVICE_ENV_TOKEN } from "./config/env.js";
import { USER_STORE_PORT } from "./domain/users/user-store.port.js";
import { HealthController } from "./health/health.controller.js";
import {
  InternalUsersController,
  MeController,
  UsersController,
} from "./infrastructure/http/user.controllers.js";
import { PrismaUserStore } from "./infrastructure/persistence/prisma-user.store.js";
import { UserPrismaService } from "./infrastructure/persistence/prisma.service.js";

@Module({
  controllers: [HealthController, MeController, UsersController, InternalUsersController],
  providers: [
    {
      provide: SERVICE_ENV_TOKEN,
      useFactory: () => parseServiceEnv(),
    },
    UserPrismaService,
    PrismaUserStore,
    {
      provide: USER_STORE_PORT,
      useExisting: PrismaUserStore,
    },
    UserManagementService,
  ],
  exports: [UserManagementService],
})
export class AppModule {}
