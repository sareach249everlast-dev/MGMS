import { Inject, Injectable } from "@nestjs/common";
import type { SessionRecord } from "../../domain/sessions/session.entity.js";
import type {
  CreateSessionInput,
  RotateSessionInput,
  RotateSessionOutcome,
  SessionStorePort,
} from "../../domain/sessions/session-store.port.js";
import { AuthPrismaService } from "./prisma.service.js";

const MAX_LISTED_ACTIVE_SESSIONS = 50;

/**
 * PostgreSQL/Prisma implementation of SessionStorePort supporting atomic refresh rotation,
 * token reuse detection across session families, and immediate revocation.
 */
@Injectable()
export class PrismaSessionStore implements SessionStorePort {
  constructor(@Inject(AuthPrismaService) private readonly prisma: AuthPrismaService) {}

  async createSession(input: CreateSessionInput): Promise<SessionRecord> {
    return this.prisma.getClient().session.create({
      data: {
        id: input.id,
        userId: input.userId,
        refreshTokenHash: input.refreshTokenHash,
        familyId: input.familyId,
        generation: 1,
        expiresAt: input.expiresAt,
      },
    });
  }

  async findById(sessionId: string): Promise<SessionRecord | null> {
    return this.prisma.getClient().session.findUnique({
      where: { id: sessionId },
    });
  }

  async findByRefreshTokenHash(refreshTokenHash: string): Promise<SessionRecord | null> {
    return this.prisma.getClient().session.findUnique({
      where: { refreshTokenHash },
    });
  }

  async listActiveByUserId(userId: string, now: Date): Promise<readonly SessionRecord[]> {
    return this.prisma.getClient().session.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: "desc" },
      take: MAX_LISTED_ACTIVE_SESSIONS,
    });
  }

  async rotateSessionAtomically(input: RotateSessionInput): Promise<RotateSessionOutcome> {
    const client = this.prisma.getClient();
    return client.$transaction(async (tx) => {
      const existing = await tx.session.findUnique({
        where: { refreshTokenHash: input.presentedTokenHash },
      });
      if (!existing) {
        return { status: "NOT_FOUND" };
      }

      if (existing.revokedAt !== null) {
        await tx.session.updateMany({
          where: { familyId: existing.familyId, revokedAt: null },
          data: { revokedAt: input.now },
        });
        return {
          status: "REUSE_DETECTED",
          familyId: existing.familyId,
          userId: existing.userId,
        };
      }

      if (existing.expiresAt <= input.now) {
        return { status: "EXPIRED" };
      }

      const credential = await tx.credential.findUnique({
        where: { userId: existing.userId },
        select: { disabledAt: true },
      });
      if (!credential || credential.disabledAt !== null) {
        await tx.session.updateMany({
          where: { familyId: existing.familyId, revokedAt: null },
          data: { revokedAt: input.now },
        });
        return { status: "DISABLED" };
      }

      const rotated = await tx.session.updateMany({
        where: {
          id: existing.id,
          revokedAt: null,
          expiresAt: { gt: input.now },
        },
        data: { revokedAt: input.now },
      });

      if (rotated.count !== 1) {
        await tx.session.updateMany({
          where: { familyId: existing.familyId, revokedAt: null },
          data: { revokedAt: input.now },
        });
        return {
          status: "REUSE_DETECTED",
          familyId: existing.familyId,
          userId: existing.userId,
        };
      }

      const nextSession = await tx.session.create({
        data: {
          id: input.nextSessionId,
          userId: existing.userId,
          refreshTokenHash: input.nextRefreshTokenHash,
          familyId: existing.familyId,
          generation: existing.generation + 1,
          rotatedFromId: existing.id,
          expiresAt: input.nextExpiresAt,
        },
      });

      return { status: "ROTATED", session: nextSession };
    });
  }

  async revokeSessionFamily(familyId: string, now: Date): Promise<number> {
    const updated = await this.prisma.getClient().session.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: now },
    });
    return updated.count;
  }

  async revokeAllUserSessions(userId: string, now: Date): Promise<number> {
    const updated = await this.prisma.getClient().session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    });
    return updated.count;
  }
}
