import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { SERVICE_ENV_TOKEN, type ServiceEnv } from "../../config/env.js";
import {
  type AuthMailAdapterPort,
  AuthMailDeliveryError,
  type AuthMailReceipt,
  type SendAuthMailInput,
} from "../../domain/mail/auth-mail-adapter.port.js";

const REQUEST_TIMEOUT_MS = 5000;

/**
 * Resend HTTP API adapter for transactional verification, invite, and reset emails.
 * Strips raw tokens and credentials from errors and relies on explicit env configuration.
 */
@Injectable()
export class ResendAuthMailAdapter implements AuthMailAdapterPort {
  constructor(@Inject(SERVICE_ENV_TOKEN) private readonly env: ServiceEnv) {}

  async sendVerificationEmail(input: SendAuthMailInput): Promise<AuthMailReceipt> {
    return this.sendEmail({
      input,
      subject: "Verify your WGMS account",
      text: `Verify your WGMS account using this single-use link (expires in ${input.expiresInMinutes} minutes): ${input.actionUrl}`,
    });
  }

  async sendPasswordResetEmail(input: SendAuthMailInput): Promise<AuthMailReceipt> {
    return this.sendEmail({
      input,
      subject: "Reset your WGMS password",
      text: `Reset your WGMS password using this single-use link (expires in ${input.expiresInMinutes} minutes): ${input.actionUrl}`,
    });
  }

  async sendInviteActivationEmail(input: SendAuthMailInput): Promise<AuthMailReceipt> {
    return this.sendEmail({
      input,
      subject: "Activate your WGMS invitation",
      text: `Activate your WGMS invitation using this single-use link (expires in ${input.expiresInMinutes} minutes): ${input.actionUrl}`,
    });
  }

  private async sendEmail(params: {
    input: SendAuthMailInput;
    subject: string;
    text: string;
  }): Promise<AuthMailReceipt> {
    if (!this.env.RESEND_API_KEY) {
      throw new AuthMailDeliveryError("Resend API key is not configured");
    }

    const endpoint = new URL("/emails", this.env.RESEND_API_BASE_URL);
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.env.RESEND_API_KEY}`,
          "content-type": "application/json",
          "x-correlation-id": params.input.correlationId,
        },
        body: JSON.stringify({
          from: this.env.EMAIL_FROM,
          to: [params.input.recipientEmail],
          subject: params.subject,
          text: params.text,
        }),
        redirect: "error",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new AuthMailDeliveryError();
    }

    if (!response.ok) {
      throw new AuthMailDeliveryError();
    }

    let messageId: string = randomUUID();
    try {
      const payload: unknown = await response.json();
      if (
        payload &&
        typeof payload === "object" &&
        "id" in payload &&
        typeof (payload as { id: unknown }).id === "string"
      ) {
        messageId = (payload as { id: string }).id;
      }
    } catch {
      throw new AuthMailDeliveryError();
    }

    return {
      provider: "resend",
      accepted: true,
      messageId,
    };
  }
}
