import { prisma } from "./prisma";
import { hmacSign } from "./rate-limit";

/**
 * Relais outbox → n8n (spec §10).
 * - Événements écrits dans la même transaction que l'action (lib/audit.ts).
 * - Flush : 5 essais max, délai croissant (30s, 2min, 8min, 30min, 2h).
 * - Sans N8N_WEBHOOK_URL, les événements restent en base (l'app fonctionne).
 */

const BACKOFFS_MS = [30_000, 120_000, 480_000, 1_800_000, 7_200_000];

let flushing = false;

export async function flushOutbox(): Promise<void> {
  const url = process.env.N8N_WEBHOOK_URL;
  const secret = process.env.N8N_WEBHOOK_SECRET;
  if (!url || flushing) return;
  flushing = true;
  try {
    const events = await prisma.outboxEvent.findMany({
      where: { sentAt: null, attempts: { lt: 5 } },
      orderBy: { createdAt: "asc" },
      take: 20,
    });

    for (const ev of events) {
      const readyAt = ev.createdAt.getTime() + BACKOFFS_MS[Math.min(ev.attempts, BACKOFFS_MS.length - 1)];
      if (Date.now() < readyAt) continue;

      const body = JSON.stringify({ type: ev.type, id: ev.id, data: ev.payload });
      try {
        if (!secret) throw new Error("N8N_WEBHOOK_SECRET manquant");
        const ts = Date.now();
        const res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-yot-signature": `t=${ts},s=${hmacSign(secret, body, ts)}`,
          },
          body,
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await prisma.outboxEvent.update({
          where: { id: ev.id },
          data: { sentAt: new Date(), attempts: { increment: 1 } },
        });
      } catch (err) {
        await prisma.outboxEvent.update({
          where: { id: ev.id },
          data: { attempts: { increment: 1 } },
        }).catch(() => {});
        console.error(`[outbox] envoi échoué ${ev.type}:`, err instanceof Error ? err.message : err);
      }
    }
  } finally {
    flushing = false;
  }
}

export function startOutboxLoop(): void {
  if (!process.env.N8N_WEBHOOK_URL) {
    console.log("📭 n8n non configuré — les événements restent en outbox.");
    return;
  }
  void flushOutbox();
  setInterval(() => void flushOutbox(), 30_000).unref();
  console.log("📬 Relais outbox → n8n démarré.");
}
