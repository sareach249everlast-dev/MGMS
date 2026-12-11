import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpException,
  Inject,
  Param,
  Post,
} from "@nestjs/common";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { TokenSessionService } from "../../application/sessions/token-session.service.js";
import { SERVICE_ENV_TOKEN, type ServiceEnv } from "../../config/env.js";
import {
  InvalidAccessTokenError,
  InvalidCredentialsError,
  InvalidSessionError,
  RefreshTokenReuseDetectedError,
  SessionAccessDeniedError,
  SessionExpiredError,
} from "../../domain/sessions/session.entity.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const loginSchema = z
  .object({
    email: z.string().trim().email().max(320),
    password: z.string().min(1).max(128),
  })
  .strict();

const refreshSchema = z
  .object({
    refreshToken: z.string().min(16).max(512),
  })
  .strict();

const logoutSchema = z
  .object({
    refreshToken: z.string().min(16).max(512).optional(),
  })
  .strict()
  .optional();

function resolveCorrelationId(headerValue: string | undefined): string {
  if (typeof headerValue === "string" && UUID_REGEX.test(headerValue.trim())) {
    return headerValue.trim();
  }
  return randomUUID();
}

function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (typeof authorizationHeader !== "string") return null;
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
  return match?.[1]?.trim() || null;
}

function buildErrorException(
  status: number,
  code: string,
  message: string,
  correlationId: string,
): HttpException {
  return new HttpException(
    {
      error: {
        code,
        message,
        fieldErrors: [],
      },
      correlationId,
    },
    status,
  );
}

/**
 * Publishes Ed25519 JWKS public verification keys per ADR-002.
 */
@Controller(".well-known")
export class JwksController {
  constructor(@Inject(TokenSessionService) private readonly sessionService: TokenSessionService) {}

  @Get("jwks.json")
  @Header("cache-control", "public, max-age=300")
  async getJwks() {
    return this.sessionService.getJwks();
  }
}

/**
 * Session and token issuance/refresh/revocation transport controller in auth-service.
 */
@Controller("auth")
export class AuthSessionController {
  constructor(@Inject(TokenSessionService) private readonly sessionService: TokenSessionService) {}

  @Post("login")
  @HttpCode(200)
  @Header("cache-control", "no-store")
  async login(@Body() body: unknown, @Headers("x-correlation-id") correlationHeader?: string) {
    const correlationId = resolveCorrelationId(correlationHeader);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      throw buildErrorException(400, "VALIDATION_ERROR", "Invalid login payload", correlationId);
    }

    try {
      const issued = await this.sessionService.loginWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
        correlationId,
      });
      return {
        data: issued,
        correlationId,
      };
    } catch (error) {
      if (error instanceof InvalidCredentialsError) {
        throw buildErrorException(401, "UNAUTHENTICATED", error.message, correlationId);
      }
      throw error;
    }
  }

  @Post("refresh")
  @HttpCode(200)
  @Header("cache-control", "no-store")
  async refresh(@Body() body: unknown, @Headers("x-correlation-id") correlationHeader?: string) {
    const correlationId = resolveCorrelationId(correlationHeader);
    const parsed = refreshSchema.safeParse(body);
    if (!parsed.success) {
      throw buildErrorException(400, "VALIDATION_ERROR", "Invalid refresh payload", correlationId);
    }

    try {
      const rotated = await this.sessionService.refreshSession({
        refreshToken: parsed.data.refreshToken,
        correlationId,
      });
      return {
        data: rotated,
        correlationId,
      };
    } catch (error) {
      if (error instanceof RefreshTokenReuseDetectedError) {
        throw buildErrorException(
          401,
          "REFRESH_TOKEN_REUSE_DETECTED",
          "Session refresh rejected",
          correlationId,
        );
      }
      if (error instanceof InvalidSessionError || error instanceof SessionExpiredError) {
        throw buildErrorException(401, "UNAUTHENTICATED", error.message, correlationId);
      }
      throw error;
    }
  }

  @Post("logout")
  @HttpCode(200)
  @Header("cache-control", "no-store")
  async logout(
    @Body() body: unknown,
    @Headers("authorization") authorizationHeader?: string,
    @Headers("x-correlation-id") correlationHeader?: string,
  ) {
    const correlationId = resolveCorrelationId(correlationHeader);
    const parsed = logoutSchema.safeParse(body);
    if (!parsed.success) {
      throw buildErrorException(400, "VALIDATION_ERROR", "Invalid logout payload", correlationId);
    }

    const accessToken = extractBearerToken(authorizationHeader);
    try {
      const result = await this.sessionService.logout({
        accessToken: accessToken ?? undefined,
        refreshToken: parsed.data?.refreshToken,
        correlationId,
      });
      return {
        data: result,
        correlationId,
      };
    } catch (error) {
      if (error instanceof InvalidAccessTokenError) {
        throw buildErrorException(401, "UNAUTHENTICATED", error.message, correlationId);
      }
      throw error;
    }
  }

  @Get("sessions")
  @Header("cache-control", "no-store")
  async listSessions(
    @Headers("authorization") authorizationHeader?: string,
    @Headers("x-correlation-id") correlationHeader?: string,
  ) {
    const correlationId = resolveCorrelationId(correlationHeader);
    const token = extractBearerToken(authorizationHeader);
    if (!token) {
      throw buildErrorException(401, "UNAUTHENTICATED", "Authentication required", correlationId);
    }

    try {
      const context = await this.sessionService.authenticateAccessToken(token);
      const sessions = await this.sessionService.listActiveSessions(context.claims.sub);
      return {
        data: { sessions },
        correlationId,
      };
    } catch (error) {
      if (
        error instanceof InvalidAccessTokenError ||
        error instanceof InvalidSessionError ||
        error instanceof SessionExpiredError
      ) {
        throw buildErrorException(401, "UNAUTHENTICATED", error.message, correlationId);
      }
      throw error;
    }
  }

  @Delete("sessions/:sessionId")
  @HttpCode(200)
  @Header("cache-control", "no-store")
  async revokeSession(
    @Param("sessionId") sessionId: string,
    @Headers("authorization") authorizationHeader?: string,
    @Headers("x-correlation-id") correlationHeader?: string,
  ) {
    const correlationId = resolveCorrelationId(correlationHeader);
    const token = extractBearerToken(authorizationHeader);
    if (!token) {
      throw buildErrorException(401, "UNAUTHENTICATED", "Authentication required", correlationId);
    }
    if (!UUID_REGEX.test(sessionId)) {
      throw buildErrorException(400, "VALIDATION_ERROR", "Invalid session ID", correlationId);
    }

    try {
      const context = await this.sessionService.authenticateAccessToken(token);
      const result = await this.sessionService.revokeOwnedSession(
        context.claims.sub,
        sessionId,
        correlationId,
      );
      return {
        data: result,
        correlationId,
      };
    } catch (error) {
      if (
        error instanceof InvalidAccessTokenError ||
        error instanceof InvalidSessionError ||
        error instanceof SessionExpiredError
      ) {
        throw buildErrorException(401, "UNAUTHENTICATED", error.message, correlationId);
      }
      if (error instanceof SessionAccessDeniedError) {
        throw buildErrorException(404, "NOT_FOUND", error.message, correlationId);
      }
      throw error;
    }
  }
}

/**
 * Private service-to-service session introspection endpoint concealed behind INTERNAL_SERVICE_TOKEN.
 */
@Controller("internal/sessions")
export class InternalAuthSessionController {
  constructor(
    @Inject(SERVICE_ENV_TOKEN) private readonly env: ServiceEnv,
    @Inject(TokenSessionService) private readonly sessionService: TokenSessionService,
  ) {}

  @Get("verify")
  @Header("cache-control", "no-store")
  async verifySession(
    @Headers("authorization") authorizationHeader?: string,
    @Headers("x-access-token") accessTokenHeader?: string,
    @Headers("x-correlation-id") correlationHeader?: string,
  ) {
    const correlationId = resolveCorrelationId(correlationHeader);
    const configured = this.env.INTERNAL_SERVICE_TOKEN;
    const presented = typeof authorizationHeader === "string" ? authorizationHeader.trim() : "";
    const digest = (v: string) => createHash("sha256").update(v, "utf8").digest();
    if (
      !configured ||
      configured.length < 32 ||
      !timingSafeEqual(digest(`Bearer ${configured}`), digest(presented))
    ) {
      throw buildErrorException(404, "NOT_FOUND", "Resource not found", correlationId);
    }

    const token = typeof accessTokenHeader === "string" ? accessTokenHeader.trim() : "";
    if (!token) {
      throw buildErrorException(401, "UNAUTHENTICATED", "Authentication required", correlationId);
    }

    try {
      const context = await this.sessionService.authenticateAccessToken(token);
      return {
        data: {
          valid: true,
          userId: context.claims.sub,
          sessionId: context.claims.sid,
          authzVersion: context.claims.authzVersion,
        },
        correlationId,
      };
    } catch (error) {
      if (
        error instanceof InvalidAccessTokenError ||
        error instanceof InvalidSessionError ||
        error instanceof SessionExpiredError
      ) {
        throw buildErrorException(401, "UNAUTHENTICATED", error.message, correlationId);
      }
      throw buildErrorException(503, "SERVICE_UNAVAILABLE", "Service unavailable", correlationId);
    }
  }
}
