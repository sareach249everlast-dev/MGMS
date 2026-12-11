import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type {
  CreateCredentialRecordInput,
  CredentialStorePort,
  DisableCredentialInput,
  UpdatePasswordHashInput,
  VerifyCredentialInput,
} from "../../domain/credentials/credential-store.port.js";
import {
  CredentialAlreadyExistsError,
  CredentialNotFoundError,
  type CredentialRecord,
  CredentialVersionConflictError,
} from "../../domain/credentials/credential.entity.js";
import { AuthPrismaService } from "./prisma.service.js";

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

/**
 * PostgreSQL/Prisma implementation of CredentialStorePort owned exclusively by auth-service.
 */
@Injectable()
export class PrismaCredentialStore implements CredentialStorePort {
  constructor(@Inject(AuthPrismaService) private readonly prisma: AuthPrismaService) {}

  async findByUserId(userId: string): Promise<CredentialRecord | null> {
    return this.prisma.getClient().credential.findUnique({
      where: { userId },
    });
  }

  async create(input: CreateCredentialRecordInput): Promise<CredentialRecord> {
    try {
      return await this.prisma.getClient().credential.create({
        data: {
          id: randomUUID(),
          userId: input.userId,
          passwordHash: input.passwordHash,
          verifiedAt: input.verifiedAt ?? null,
          version: 1,
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new CredentialAlreadyExistsError(input.userId);
      }
      throw new Error("Failed to persist credential record");
    }
  }

  async updatePasswordHash(input: UpdatePasswordHashInput): Promise<CredentialRecord> {
    return this.updateWithVersionGuard(input.userId, input.expectedVersion, {
      passwordHash: input.passwordHash,
    });
  }

  async markVerified(input: VerifyCredentialInput): Promise<CredentialRecord> {
    return this.updateWithVersionGuard(input.userId, input.expectedVersion, {
      verifiedAt: input.verifiedAt,
    });
  }

  async setDisabled(input: DisableCredentialInput): Promise<CredentialRecord> {
    return this.updateWithVersionGuard(input.userId, input.expectedVersion, {
      disabledAt: input.disabledAt,
    });
  }

  private async updateWithVersionGuard(
    userId: string,
    expectedVersion: number,
    fields: {
      passwordHash?: string;
      verifiedAt?: Date | null;
      disabledAt?: Date | null;
    },
  ): Promise<CredentialRecord> {
    const client = this.prisma.getClient();
    const updated = await client.credential.updateMany({
      where: {
        userId,
        version: expectedVersion,
      },
      data: {
        ...fields,
        version: {
          increment: 1,
        },
      },
    });

    if (updated.count === 1) {
      const fresh = await client.credential.findUnique({ where: { userId } });
      if (!fresh) {
        throw new CredentialNotFoundError(userId);
      }
      return fresh;
    }

    const existing = await client.credential.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!existing) {
      throw new CredentialNotFoundError(userId);
    }
    throw new CredentialVersionConflictError(userId);
  }
}
