import { Module } from "@nestjs/common";
import { AccountLifecycleService } from "./application/accounts/account-lifecycle.service.js";
import { CredentialService } from "./application/credentials/credential.service.js";
import { TokenSessionService } from "./application/sessions/token-session.service.js";
import { parseServiceEnv, type ServiceEnv, SERVICE_ENV_TOKEN } from "./config/env.js";
import {
  CREDENTIAL_STORE_PORT,
  PASSWORD_HASHER_PORT,
} from "./domain/credentials/credential-store.port.js";
import { AUTH_MAIL_ADAPTER_PORT } from "./domain/mail/auth-mail-adapter.port.js";
import {
  ACCESS_TOKEN_ISSUER_PORT,
  SESSION_STORE_PORT,
} from "./domain/sessions/session-store.port.js";
import {
  ACCOUNT_LOOKUP_PORT,
  ACTION_TOKEN_STORE_PORT,
} from "./domain/tokens/action-token-store.port.js";
import { HealthController } from "./health/health.controller.js";
import { Argon2PasswordHasher } from "./infrastructure/credentials/argon2-password.hasher.js";
import { HttpUserAccountLookupAdapter } from "./infrastructure/directory/http-user-account-lookup.adapter.js";
import { UnconfiguredAccountLookupAdapter } from "./infrastructure/directory/unconfigured-account-lookup.adapter.js";
import { AuthAccountController } from "./infrastructure/http/auth-account.controller.js";
import {
  AuthSessionController,
  InternalAuthSessionController,
  JwksController,
} from "./infrastructure/http/auth-session.controller.js";
import { ResendAuthMailAdapter } from "./infrastructure/mail/resend-auth-mail.adapter.js";
import { SyntheticAuthMailAdapter } from "./infrastructure/mail/synthetic-auth-mail.adapter.js";
import { AUTH_AUDIT_OUTBOX_PORT } from "./domain/audit/auth-audit-outbox.port.js";
import { PrismaActionTokenStore } from "./infrastructure/persistence/prisma-action-token.store.js";
import { PrismaAuthOutboxStore } from "./infrastructure/persistence/prisma-auth-outbox.store.js";
import { PrismaCredentialStore } from "./infrastructure/persistence/prisma-credential.store.js";
import { PrismaSessionStore } from "./infrastructure/persistence/prisma-session.store.js";
import { AuthPrismaService } from "./infrastructure/persistence/prisma.service.js";
import { EdDsaTokenService } from "./infrastructure/tokens/eddsa-token.service.js";

@Module({
  controllers: [
    HealthController,
    AuthAccountController,
    AuthSessionController,
    InternalAuthSessionController,
    JwksController,
  ],
  providers: [
    {
      provide: SERVICE_ENV_TOKEN,
      useFactory: () => parseServiceEnv(),
    },
    AuthPrismaService,
    Argon2PasswordHasher,
    PrismaCredentialStore,
    PrismaActionTokenStore,
    PrismaAuthOutboxStore,
    PrismaSessionStore,
    EdDsaTokenService,
    SyntheticAuthMailAdapter,
    ResendAuthMailAdapter,
    HttpUserAccountLookupAdapter,
    UnconfiguredAccountLookupAdapter,
    {
      provide: CREDENTIAL_STORE_PORT,
      useExisting: PrismaCredentialStore,
    },
    {
      provide: PASSWORD_HASHER_PORT,
      useExisting: Argon2PasswordHasher,
    },
    {
      provide: ACTION_TOKEN_STORE_PORT,
      useExisting: PrismaActionTokenStore,
    },
    {
      provide: SESSION_STORE_PORT,
      useExisting: PrismaSessionStore,
    },
    {
      provide: AUTH_AUDIT_OUTBOX_PORT,
      useExisting: PrismaAuthOutboxStore,
    },
    {
      provide: ACCESS_TOKEN_ISSUER_PORT,
      useExisting: EdDsaTokenService,
    },
    {
      provide: ACCOUNT_LOOKUP_PORT,
      inject: [SERVICE_ENV_TOKEN, HttpUserAccountLookupAdapter, UnconfiguredAccountLookupAdapter],
      useFactory: (
        env: ServiceEnv,
        httpLookup: HttpUserAccountLookupAdapter,
        unconfigured: UnconfiguredAccountLookupAdapter,
      ) => (env.USER_SERVICE_ORIGIN && env.INTERNAL_SERVICE_TOKEN ? httpLookup : unconfigured),
    },
    {
      provide: AUTH_MAIL_ADAPTER_PORT,
      inject: [SERVICE_ENV_TOKEN, SyntheticAuthMailAdapter, ResendAuthMailAdapter],
      useFactory: (
        env: ServiceEnv,
        synthetic: SyntheticAuthMailAdapter,
        resend: ResendAuthMailAdapter,
      ) => (env.MAIL_PROVIDER === "resend" ? resend : synthetic),
    },
    CredentialService,
    AccountLifecycleService,
    TokenSessionService,
  ],
  exports: [CredentialService, AccountLifecycleService, TokenSessionService],
})
export class AppModule {}
