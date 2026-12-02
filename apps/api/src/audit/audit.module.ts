import { Global, Injectable, Logger, Module } from "@nestjs/common";
import { Prisma } from "@jackstl/database";
import { Db, PrismaService } from "../common/prisma/prisma.module";
import { RequestContext } from "../common/request-context";
import type { AuthUser } from "../common/decorators";

export interface AuditEntry {
  actor?: Pick<AuthUser, "id" | "role"> | null;
  /** dot.notation verb, e.g. payment.proof.approve */
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
}

/** Writes the immutable audit trail. Pass a transaction client so the log commits atomically with the change. */
@Injectable()
export class AuditService {
  private readonly log = new Logger("Audit");
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, db: Db = this.prisma): Promise<void> {
    const ctx = RequestContext.get();
    await db.auditLog.create({
      data: {
        actorId: entry.actor?.id ?? null,
        actorRole: (entry.actor?.role as never) ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        before: (entry.before ?? undefined) as Prisma.InputJsonValue | undefined,
        after: (entry.after ?? undefined) as Prisma.InputJsonValue | undefined,
        ipAddress: ctx?.ip,
        userAgent: ctx?.userAgent,
        requestId: ctx?.requestId,
      },
    });
  }

  /** Best-effort variant for non-transactional contexts: an audit failure must not break the user's request. */
  async recordSafe(entry: AuditEntry): Promise<void> {
    try {
      await this.record(entry);
    } catch (e) {
      this.log.error(`Failed to write audit log ${entry.action}: ${(e as Error).message}`);
    }
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
