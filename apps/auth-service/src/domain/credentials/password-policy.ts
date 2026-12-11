export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

/**
 * Approved ADR-002 Argon2id work factor parameters (64 MiB memory, t=3, p=1).
 */
export const APPROVED_ARGON2_OPTIONS = {
  memoryCost: 65_536,
  timeCost: 3,
  parallelism: 1,
} as const;

export class PasswordPolicyError extends Error {
  readonly code = "INVALID_PASSWORD";

  constructor(message: string) {
    super(message);
    this.name = "PasswordPolicyError";
  }
}

/**
 * Validates candidate password bounds without embedding plaintext values in error messages.
 */
export function validatePlaintextPassword(password: string): void {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw new PasswordPolicyError(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`,
    );
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new PasswordPolicyError(`Password must not exceed ${MAX_PASSWORD_LENGTH} characters`);
  }
  if (password.trim().length === 0) {
    throw new PasswordPolicyError("Password cannot consist only of whitespace");
  }
}
