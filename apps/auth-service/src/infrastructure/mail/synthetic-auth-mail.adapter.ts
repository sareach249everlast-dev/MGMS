import { Injectable, Logger } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import type {
  AuthMailAdapterPort,
  AuthMailReceipt,
  SendAuthMailInput,
} from "../../domain/mail/auth-mail-adapter.port.js";

export interface RedactedDispatchRecord {
  readonly messageId: string;
  readonly purpose: "EMAIL_VERIFICATION" | "PASSWORD_RESET" | "INVITE_ACTIVATION";
  readonly recipientDigest: string;
  readonly expiresInMinutes: number;
  readonly correlationId: string;
  readonly timestamp: string;
}

const MAX_RETAINED_RECORDS = 100;

/**
 * Local/test mail adapter that verifies outgoing mail contracts without sending live email or retaining tokens.
 */
@Injectable()
export class SyntheticAuthMailAdapter implements AuthMailAdapterPort {
  private readonly logger = new Logger(SyntheticAuthMailAdapter.name);
  private readonly dispatches: RedactedDispatchRecord[] = [];

  async sendVerificationEmail(input: SendAuthMailInput): Promise<AuthMailReceipt> {
    return this.record("EMAIL_VERIFICATION", input);
  }

  async sendPasswordResetEmail(input: SendAuthMailInput): Promise<AuthMailReceipt> {
    return this.record("PASSWORD_RESET", input);
  }

  async sendInviteActivationEmail(input: SendAuthMailInput): Promise<AuthMailReceipt> {
    return this.record("INVITE_ACTIVATION", input);
  }

  getRecentDispatches(): readonly RedactedDispatchRecord[] {
    return [...this.dispatches];
  }

  private record(
    purpose: RedactedDispatchRecord["purpose"],
    input: SendAuthMailInput,
  ): AuthMailReceipt {
    const messageId = `synthetic-${randomUUID()}`;
    const entry: RedactedDispatchRecord = {
      messageId,
      purpose,
      recipientDigest: createHash("sha256")
        .update(input.recipientEmail.trim().toLowerCase(), "utf8")
        .digest("hex")
        .slice(0, 12),
      expiresInMinutes: input.expiresInMinutes,
      correlationId: input.correlationId,
      timestamp: new Date().toISOString(),
    };
    this.dispatches.push(entry);
    if (this.dispatches.length > MAX_RETAINED_RECORDS) {
      this.dispatches.shift();
    }
    this.logger.log(
      `Recorded synthetic auth email dispatch ${JSON.stringify({
        messageId,
        purpose,
        correlationId: input.correlationId,
      })}`,
    );
    return {
      provider: "synthetic",
      accepted: true,
      messageId,
    };
  }
}
