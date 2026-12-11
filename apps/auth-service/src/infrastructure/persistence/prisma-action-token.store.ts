import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { ActionTokenRecord } from "../../domain/tokens/action-token.entity.js";
import type {
  ActionTokenStorePort,
  ConsumeActionTokenInput,
  IssueActionTokenInput,
} from "../../domain/tokens/action-token-store.port.js";
import { AuthPrismaService } from "./prisma.service.js";

/**
 * PostgreSQL/Prisma implementation of single-use expiring ActionToken storage.
 */
@Injectable()
export class PrismaActionTokenStore implements ActionTokenStorePort {
  constructor(@Inject(AuthPrismaService) private readonly prisma: AuthPrismaService) {}

  async replaceActiveToken(input: IssueActionTokenInput): Promise<ActionTokenRecord> {
    const client = this.prisma.getClient();
    return client.$transaction(async (tx) => {
      await tx.actionToken.updateMany({
        where: {
          userId: input.userId,
          purpose: input.purpose,
          consumedAt: null,
        },
        data: {
          consumedAt: input.now,
        },
      });

      return tx.actionToken.create({
        data: {
          id: randomUUID(),
          userId: input.userId,
          purpose: input.purpose,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt,
        },
      });
    });
  }

  async consumeValidToken(input: ConsumeActionTokenInput): Promise<ActionTokenRecord | null> {
    const client = this.prisma.getClient();
    return client.$transaction(async (tx) => {
      const existing = await tx.actionToken.findUnique({
        where: { tokenHash: input.tokenHash },
      });

      if (
        !existing ||
        existing.purpose !== input.purpose ||
        existing.consumedAt !== null ||
        existing.expiresAt <= input.now
      ) {
        return null;
      }

      const updated = await tx.actionToken.updateMany({
        where: {
          id: existing.id,
          consumedAt: null,
          expiresAt: { gt: input.now },
        },
        data: {
          consumedAt: input.now,
        },
      });

      if (updated.count !== 1) {
        return null;
      }

      return {
        ...existing,
        consumedAt: input.now,
      };
    });
  }

  async revokeActiveTokensForUser(
    userId: string,
    purpose: ActionTokenRecord["purpose"],
    now: Date,
  ): Promise<number> {
    const updated = await this.prisma.getClient().actionToken.updateMany({
      where: {
        userId,
        purpose,
        consumedAt: null,
      },
      data: {
        consumedAt: now,
      },
    });
    return updated.count;
  }
}
