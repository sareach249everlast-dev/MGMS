import { Module } from "@nestjs/common";
import { CredentialService } from "./application/credentials/credential.service.js";
import { parseServiceEnv, SERVICE_ENV_TOKEN } from "./config/env.js";
import {
  CREDENTIAL_STORE_PORT,
  PASSWORD_HASHER_PORT,
} from "./domain/credentials/credential-store.port.js";
import { HealthController } from "./health/health.controller.js";
import { Argon2PasswordHasher } from "./infrastructure/credentials/argon2-password.hasher.js";
import { PrismaCredentialStore } from "./infrastructure/persistence/prisma-credential.store.js";
import { AuthPrismaService } from "./infrastructure/persistence/prisma.service.js";

@Module({
  controllers: [HealthController],
  providers: [
    {
      provide: SERVICE_ENV_TOKEN,
      useFactory: () => parseServiceEnv(),
    },
    AuthPrismaService,
    Argon2PasswordHasher,
    PrismaCredentialStore,
    {
      provide: CREDENTIAL_STORE_PORT,
      useExisting: PrismaCredentialStore,
    },
    {
      provide: PASSWORD_HASHER_PORT,
      useExisting: Argon2PasswordHasher,
    },
    CredentialService,
  ],
  exports: [CredentialService],
})
export class AppModule {}
