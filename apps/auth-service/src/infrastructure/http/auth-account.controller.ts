import { Body, Controller, Headers, HttpCode, HttpException, Inject, Post } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AccountLifecycleService } from "../../application/accounts/account-lifecycle.service.js";
import { PasswordPolicyError } from "../../domain/credentials/password-policy.js";
import {
  InvalidOrExpiredActionTokenError,
  RegistrationDisabledError,
} from "../../domain/tokens/action-token.entity.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const verifyEmailSchema = z
  .object({
    token: z.string().trim().min(16).max(256),
  })
  .strict();

const forgotPasswordSchema = z
  .object({
    email: z.string().trim().email().max(320),
  })
  .strict();

const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(16).max(256),
    newPassword: z.string(),
  })
  .strict();

function resolveCorrelationId(headerValue: string | undefined): string {
  if (typeof headerValue === "string" && UUID_REGEX.test(headerValue.trim())) {
    return headerValue.trim();
  }
  return randomUUID();
}

function buildErrorException(
  status: number,
  code: string,
  message: string,
  correlationId: string,
  fieldErrors: ReadonlyArray<{ field: string; code: string; message: string }> = [],
): HttpException {
  return new HttpException(
    {
      error: {
        code,
        message,
        fieldErrors,
      },
      correlationId,
    },
    status,
  );
}

/**
 * Public credential lifecycle endpoints enforcing D03 (admin/invite-only registration),
 * single-use expiring tokens, strict DTO validation, and enumeration-safe responses.
 */
@Controller("auth")
export class AuthAccountController {
  constructor(
    @Inject(AccountLifecycleService)
    private readonly lifecycleService: AccountLifecycleService,
  ) {}

  @Post("register")
  async register(@Headers("x-correlation-id") correlationHeader?: string): Promise<never> {
    const correlationId = resolveCorrelationId(correlationHeader);
    try {
      return await this.lifecycleService.attemptPublicSignup(correlationId);
    } catch (error) {
      if (error instanceof RegistrationDisabledError) {
        throw buildErrorException(403, "FORBIDDEN", error.message, correlationId);
      }
      throw error;
    }
  }

  @Post("verify-email")
  @HttpCode(200)
  async verifyEmail(
    @Body() body: unknown,
    @Headers("x-correlation-id") correlationHeader?: string,
  ) {
    const correlationId = resolveCorrelationId(correlationHeader);
    const parsed = verifyEmailSchema.safeParse(body);
    if (!parsed.success) {
      throw buildErrorException(
        400,
        "VALIDATION_ERROR",
        "Invalid verification request",
        correlationId,
      );
    }

    try {
      const verified = await this.lifecycleService.verifyEmailWithToken({
        token: parsed.data.token,
        correlationId,
      });
      return {
        data: {
          verified: true,
          userId: verified.userId,
          verifiedAt: verified.verifiedAt,
        },
        correlationId,
      };
    } catch (error) {
      if (error instanceof InvalidOrExpiredActionTokenError) {
        throw buildErrorException(400, "BAD_REQUEST", error.message, correlationId);
      }
      throw error;
    }
  }

  @Post("forgot-password")
  @HttpCode(202)
  async forgotPassword(
    @Body() body: unknown,
    @Headers("x-correlation-id") correlationHeader?: string,
  ) {
    const correlationId = resolveCorrelationId(correlationHeader);
    const parsed = forgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      throw buildErrorException(
        400,
        "VALIDATION_ERROR",
        "Invalid password reset request",
        correlationId,
        [{ field: "email", code: "INVALID_EMAIL", message: "Valid email is required" }],
      );
    }

    const result = await this.lifecycleService.requestPasswordReset({
      email: parsed.data.email,
      correlationId,
    });
    return {
      data: result,
      correlationId,
    };
  }

  @Post("reset-password")
  @HttpCode(200)
  async resetPassword(
    @Body() body: unknown,
    @Headers("x-correlation-id") correlationHeader?: string,
  ) {
    const correlationId = resolveCorrelationId(correlationHeader);
    const parsed = resetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      throw buildErrorException(
        400,
        "VALIDATION_ERROR",
        "Invalid password reset payload",
        correlationId,
      );
    }

    try {
      const result = await this.lifecycleService.resetPasswordWithToken({
        token: parsed.data.token,
        newPassword: parsed.data.newPassword,
        correlationId,
      });
      return {
        data: result,
        correlationId,
      };
    } catch (error) {
      if (error instanceof PasswordPolicyError) {
        throw buildErrorException(422, "VALIDATION_ERROR", error.message, correlationId, [
          { field: "newPassword", code: error.code, message: error.message },
        ]);
      }
      if (error instanceof InvalidOrExpiredActionTokenError) {
        throw buildErrorException(400, "BAD_REQUEST", error.message, correlationId);
      }
      throw error;
    }
  }
}
