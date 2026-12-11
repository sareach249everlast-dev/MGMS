import { Injectable } from "@nestjs/common";
import argon2 from "argon2";
import { randomBytes } from "node:crypto";
import type { PasswordHasherPort } from "../../domain/credentials/credential-store.port.js";
import {
  APPROVED_ARGON2_OPTIONS,
  MAX_PASSWORD_LENGTH,
  validatePlaintextPassword,
} from "../../domain/credentials/password-policy.js";

const ARGON2ID_HASH_PREFIX = "$argon2id$";

/**
 * Argon2id password hasher adhering to ADR-002 (64 MiB memory, timeCost 3, parallelism 1).
 */
@Injectable()
export class Argon2PasswordHasher implements PasswordHasherPort {
  private dummyHashPromise?: Promise<string>;

  async hash(plaintext: string): Promise<string> {
    validatePlaintextPassword(plaintext);
    return argon2.hash(plaintext, {
      type: argon2.argon2id,
      memoryCost: APPROVED_ARGON2_OPTIONS.memoryCost,
      timeCost: APPROVED_ARGON2_OPTIONS.timeCost,
      parallelism: APPROVED_ARGON2_OPTIONS.parallelism,
    });
  }

  async verify(storedHash: string, candidate: string): Promise<boolean> {
    if (
      typeof storedHash !== "string" ||
      !storedHash.startsWith(ARGON2ID_HASH_PREFIX) ||
      typeof candidate !== "string" ||
      candidate.length === 0 ||
      candidate.length > MAX_PASSWORD_LENGTH
    ) {
      return false;
    }

    try {
      return await argon2.verify(storedHash, candidate);
    } catch {
      return false;
    }
  }

  async verifyTimingDummy(candidate: string): Promise<void> {
    if (!this.dummyHashPromise) {
      this.dummyHashPromise = argon2.hash(randomBytes(24).toString("hex"), {
        type: argon2.argon2id,
        memoryCost: APPROVED_ARGON2_OPTIONS.memoryCost,
        timeCost: APPROVED_ARGON2_OPTIONS.timeCost,
        parallelism: APPROVED_ARGON2_OPTIONS.parallelism,
      });
    }

    const dummyHash = await this.dummyHashPromise;
    await this.verify(dummyHash, candidate);
  }

  needsRehash(storedHash: string): boolean {
    if (!storedHash.startsWith(ARGON2ID_HASH_PREFIX)) {
      return true;
    }
    return argon2.needsRehash(storedHash, {
      memoryCost: APPROVED_ARGON2_OPTIONS.memoryCost,
      timeCost: APPROVED_ARGON2_OPTIONS.timeCost,
      parallelism: APPROVED_ARGON2_OPTIONS.parallelism,
    });
  }
}
