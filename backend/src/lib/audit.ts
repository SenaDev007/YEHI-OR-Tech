import { Prisma } from "@prisma/client";

/**
 * Journal d'audit (append-only) et événements outbox — écrits dans la même
 * transaction que l'action (spec §5, §10).
 */
type Tx = Prisma.TransactionClient;

export async function auditLog(
  tx: Tx,
  data: {
    projectId?: string | null;
    actorId?: string | null;
    action: string;
    meta?: Record<string, unknown>;
    ip?: string | null;
  }
) {
  await tx.auditLog.create({
    data: {
      projectId: data.projectId ?? null,
      actorId: data.actorId ?? null,
      action: data.action,
      meta: (data.meta ?? undefined) as Prisma.InputJsonValue | undefined,
      ip: data.ip ?? null,
    },
  });
}

export async function enqueueEvent(tx: Tx, type: string, payload: Record<string, unknown>) {
  await tx.outboxEvent.create({
    data: {
      type,
      payload: payload as Prisma.InputJsonValue,
    },
  });
}
