export const AUTH_MAIL_ADAPTER_PORT = Symbol("AUTH_MAIL_ADAPTER_PORT");

export interface SendAuthMailInput {
  readonly recipientEmail: string;
  readonly actionUrl: string;
  readonly expiresInMinutes: number;
  readonly correlationId: string;
}

export interface AuthMailReceipt {
  readonly provider: "synthetic" | "resend";
  readonly accepted: true;
  readonly messageId: string;
}

export class AuthMailDeliveryError extends Error {
  readonly code = "SERVICE_UNAVAILABLE";

  constructor(message = "Unable to dispatch authentication email") {
    super(message);
    this.name = "AuthMailDeliveryError";
  }
}

export interface AuthMailAdapterPort {
  sendVerificationEmail(input: SendAuthMailInput): Promise<AuthMailReceipt>;
  sendPasswordResetEmail(input: SendAuthMailInput): Promise<AuthMailReceipt>;
  sendInviteActivationEmail(input: SendAuthMailInput): Promise<AuthMailReceipt>;
}
