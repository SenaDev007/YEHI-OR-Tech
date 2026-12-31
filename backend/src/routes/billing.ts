import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { getSessionUser, requireAuth, requireRole, error, ROLES } from "../lib/rbac";
import { clientIp, hmacVerify } from "../lib/rate-limit";
import { auditLog, enqueueEvent } from "../lib/audit";
import { defaultSchedule } from "../lib/workflow";
import { loadProjectFor } from "./projects";
import { createCheckout, verifyTransaction } from "../lib/fedapay";
import { CONTRACT_TEMPLATE, renderTemplate, formatXOF } from "../lib/templates";

export const priceItemsRouter = Router();
export const quotesRouter = Router();
export const paymentsRouter = Router();
export const fedapayWebhookRouter = Router();

const staff = (role: string) => role === ROLES.ADMIN || role === ROLES.PM;

// ------------------------------------------------------------
// CRUD /api/price-items — ADMIN
// ------------------------------------------------------------
const priceSchema = z.object({
  code: z.string().min(2).max(60).regex(/^[A-Z0-9-]+$/, "Code en MAJUSCULES et tirets"),
  label: z.string().min(2).max(200),
  unit: z.string().max(50).default("forfait"),
  unitPrice: z.number().int().positive(),
  projectTypes: z.array(z.string()).default([]),
  active: z.boolean().default(true),
});

priceItemsRouter.get("/", requireAuth, async (_req: Request, res: Response) => {
  try {
    const items = await prisma.priceItem.findMany({ orderBy: [{ code: "asc" }] });
    return res.json({ ok: true, data: items });
  } catch (err) {
    console.error("[price-items/list]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

priceItemsRouter.post("/", requireAuth, requireRole(ROLES.ADMIN), async (req: Request, res: Response) => {
  try {
    const parsed = priceSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());
    const item = await prisma.priceItem.upsert({
      where: { code: parsed.data.code },
      create: parsed.data as Prisma.PriceItemUncheckedCreateInput,
      update: parsed.data as Prisma.PriceItemUpdateInput,
    });
    return res.status(201).json({ ok: true, data: item });
  } catch (err) {
    console.error("[price-items/create]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

priceItemsRouter.patch("/:id", requireAuth, requireRole(ROLES.ADMIN), async (req: Request, res: Response) => {
  try {
    const parsed = priceSchema.partial().safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());
    const item = await prisma.priceItem.update({ where: { id: req.params.id }, data: parsed.data as Prisma.PriceItemUpdateInput });
    return res.json({ ok: true, data: item });
  } catch (err) {
    console.error("[price-items/patch]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

priceItemsRouter.delete("/:id", requireAuth, requireRole(ROLES.ADMIN), async (req: Request, res: Response) => {
  try {
    await prisma.priceItem.update({ where: { id: req.params.id }, data: { active: false } });
    return res.json({ ok: true });
  } catch (err) {
    console.error("[price-items/delete]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// POST /api/projects/:id/quotes — devis, total calculé côté serveur
// ------------------------------------------------------------
const quoteSchema = z.object({
  lines: z.array(z.object({
    priceItemId: z.string().optional(),
    label: z.string().min(1).max(200),
    qty: z.number().positive().default(1),
    unitPrice: z.number().int().positive(),
  })).min(1),
  validUntil: z.string().datetime().optional(),
});

quotesRouter.post("/projects/:id/quotes", requireAuth, requireRole(ROLES.ADMIN, ROLES.PM), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const parsed = quoteSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);

    const total = parsed.data.lines.reduce((s, l) => s + Math.round(l.qty * l.unitPrice), 0);
    const schedule = defaultSchedule(total);
    const version = (await prisma.projectQuote.count({ where: { projectId: project!.id } })) + 1;

    const quote = await prisma.$transaction(async (tx) => {
      const q = await tx.projectQuote.create({
        data: {
          projectId: project!.id,
          version,
          status: "DRAFT",
          total,
          validUntil: parsed.data.validUntil ? new Date(parsed.data.validUntil) : new Date(Date.now() + 30 * 864e5),
          schedule: schedule as never,
          lines: {
            create: parsed.data.lines.map((l) => ({
              priceItemId: l.priceItemId || null,
              label: l.label,
              qty: l.qty,
              unitPrice: l.unitPrice,
              total: Math.round(l.qty * l.unitPrice),
            })),
          },
        },
        include: { lines: true },
      });
      await auditLog(tx, { projectId: project!.id, actorId: user.sub, action: "quote.created", meta: { version, total }, ip: clientIp(req) });
      return q;
    });
    return res.status(201).json({ ok: true, data: quote });
  } catch (err) {
    console.error("[quotes/create]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// PATCH /api/quotes/:id — seulement DRAFT
// ------------------------------------------------------------
quotesRouter.patch("/quotes/:id", requireAuth, requireRole(ROLES.ADMIN, ROLES.PM), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const quote = await prisma.projectQuote.findUnique({ where: { id: req.params.id }, include: { project: true, lines: true } });
    if (!quote || quote.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Devis introuvable");
    if (user.role === ROLES.PM && quote.project.ownerId !== user.sub) return error(res, 404, "NOT_FOUND", "Devis introuvable");
    if (quote.status !== "DRAFT") return error(res, 409, "NOT_DRAFT", `Devis ${quote.status} — créez une nouvelle version`);
    const parsed = quoteSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());

    const total = parsed.data.lines.reduce((s, l) => s + Math.round(l.qty * l.unitPrice), 0);
    const updated = await prisma.$transaction(async (tx) => {
      await tx.quoteLine.deleteMany({ where: { quoteId: quote.id } });
      const q = await tx.projectQuote.update({
        where: { id: quote.id },
        data: {
          total,
          schedule: defaultSchedule(total) as never,
          validUntil: parsed.data.validUntil ? new Date(parsed.data.validUntil) : undefined,
          lines: { create: parsed.data.lines.map((l) => ({ priceItemId: l.priceItemId || null, label: l.label, qty: l.qty, unitPrice: l.unitPrice, total: Math.round(l.qty * l.unitPrice) })) },
        },
        include: { lines: true },
      });
      await auditLog(tx, { projectId: quote.projectId, actorId: user.sub, action: "quote.updated", meta: { version: q.version, total }, ip: clientIp(req) });
      return q;
    });
    return res.json({ ok: true, data: updated });
  } catch (err) {
    console.error("[quotes/patch]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// POST /api/quotes/:id/send
// ------------------------------------------------------------
quotesRouter.post("/quotes/:id/send", requireAuth, requireRole(ROLES.ADMIN, ROLES.PM), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const quote = await prisma.projectQuote.findUnique({ where: { id: req.params.id }, include: { project: { include: { customer: true } } } });
    if (!quote || quote.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Devis introuvable");
    if (quote.status !== "DRAFT") return error(res, 409, "NOT_DRAFT", `Devis ${quote.status}`);
    const updated = await prisma.$transaction(async (tx) => {
      const q = await tx.projectQuote.update({ where: { id: quote.id }, data: { status: "SENT" } });
      await auditLog(tx, { projectId: quote.projectId, actorId: user.sub, action: "quote.sent", meta: { version: q.version, total: q.total }, ip: clientIp(req) });
      await enqueueEvent(tx, "quote.sent", { projectId: quote.projectId, reference: quote.project.reference, version: q.version, total: q.total, clientEmail: quote.project.customer.email });
      return q;
    });
    return res.json({ ok: true, data: updated });
  } catch (err) {
    console.error("[quotes/send]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// POST /api/quotes/:id/decision {decision: ACCEPTED|REJECTED} — CLIENT
// ACCEPTED → contrat généré depuis le modèle + paiements créés
// ------------------------------------------------------------
const quoteDecisionSchema = z.object({ decision: z.enum(["ACCEPTED", "REJECTED"]), comment: z.string().max(2000).optional() });

quotesRouter.post("/quotes/:id/decision", requireAuth, async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const parsed = quoteDecisionSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Décision requise", parsed.error.flatten());
    const quote = await prisma.projectQuote.findUnique({ where: { id: req.params.id }, include: { lines: true, project: { include: { customer: true, documents: true } } } });
    if (!quote || quote.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Devis introuvable");
    if (user.role !== ROLES.CLIENT) return error(res, 403, "FORBIDDEN", "Décision réservée au client");
    if (quote.project.customer.userId !== user.sub) return error(res, 404, "NOT_FOUND", "Devis introuvable");
    if (quote.status !== "SENT") return error(res, 409, "NOT_SENT", `Devis ${quote.status}`);

    const schedule = (quote.schedule as Array<{ milestone: string; label: string; amount: number }> | null) || [];
    const updated = await prisma.$transaction(async (tx) => {
      const q = await tx.projectQuote.update({
        where: { id: quote.id },
        data: {
          status: parsed.data.decision,
          ...(parsed.data.decision === "ACCEPTED"
            ? {
                contractAcceptedAt: new Date(),
                contractAcceptedBy: user.email,
                contractAcceptedIp: clientIp(req),
                contractHash: require("crypto").createHash("sha256").update(JSON.stringify({ total: quote.total, schedule, lines: quote.lines })).digest("hex"),
              }
            : {}),
        },
      });

      if (parsed.data.decision === "ACCEPTED") {
        // Paiements PENDING issus de l'échéancier
        for (const s of schedule) {
          await tx.projectPayment.create({
            data: {
              projectId: quote.projectId,
              quoteId: quote.id,
              milestone: s.milestone,
              label: s.label,
              amount: s.amount,
              status: "PENDING",
            },
          });
        }
        // Contrat généré depuis le modèle (sans IA)
        const contractExisting = await tx.projectDocument.count({ where: { projectId: quote.projectId, kind: "CONTRACT" } });
        if (contractExisting === 0) {
          const specDoc = await tx.projectDocument.findFirst({ where: { projectId: quote.projectId, kind: "SPEC", status: "APPROVED" }, orderBy: { version: "desc" } });
          const scheduleTable = schedule.map((s) => `| ${s.label} | ${formatXOF(s.amount)} |`).join("\n");
          const contractMd = renderTemplate(CONTRACT_TEMPLATE, {
            reference: quote.project.reference,
            title: quote.project.title,
            clientName: quote.project.customer.name,
            clientCompany: "",
            date: new Date().toLocaleDateString("fr-FR"),
            total: quote.total,
            totalFormatted: formatXOF(quote.total),
            scheduleTable,
            specVersion: specDoc ? `v${specDoc.version}` : "à venir",
            projectType: quote.project.type,
            scopeSpec: "",
            contentHash: "",
          });
          await tx.projectDocument.create({
            data: {
              projectId: quote.projectId,
              kind: "CONTRACT",
              version: 1,
              status: "DRAFT",
              contentMd: contractMd,
              source: "TEMPLATE",
              authorId: user.sub,
            },
          });
        }
      }

      await auditLog(tx, { projectId: quote.projectId, actorId: user.sub, action: "quote.decided", meta: { version: q.version, decision: parsed.data.decision }, ip: clientIp(req) });
      await enqueueEvent(tx, "quote.decided", { projectId: quote.projectId, reference: quote.project.reference, decision: parsed.data.decision, version: q.version });
      return q;
    });
    return res.json({ ok: true, data: updated });
  } catch (err) {
    console.error("[quotes/decision]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// POST /api/payments/:id/checkout — URL FedaPay
// ------------------------------------------------------------
paymentsRouter.post("/payments/:id/checkout", requireAuth, async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const payment = await prisma.projectPayment.findUnique({ where: { id: req.params.id }, include: { project: { include: { customer: true } } } });
    if (!payment || payment.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Paiement introuvable");
    if (user.role === ROLES.CLIENT && payment.project.customer.userId !== user.sub) return error(res, 404, "NOT_FOUND", "Paiement introuvable");
    if (payment.status !== "PENDING") return error(res, 409, "NOT_PENDING", `Paiement ${payment.status}`);
    if (!process.env.FEDAPAY_SECRET_KEY) return error(res, 503, "FEDAPAY_UNAVAILABLE", "Paiement en ligne non configuré");

    const customer = payment.project.customer;
    const baseUrl = process.env.APP_PUBLIC_URL || "https://yehiortech.com";
    const checkout = await createCheckout({
      description: `${payment.project.reference} — ${payment.label || payment.milestone}`,
      amount: payment.amount,
      customer: { firstname: customer.name, email: customer.email || undefined, phone: customer.phone || undefined },
      callbackUrl: `${baseUrl}/client/projets/${payment.project.id}?payment=${payment.id}`,
      metadata: { paymentId: payment.id, projectId: payment.project.id, reference: payment.project.reference },
    });

    const updated = await prisma.projectPayment.update({
      where: { id: payment.id },
      data: { providerRef: checkout.providerRef, method: "FEDAPAY" },
    });
    return res.json({ ok: true, data: { url: checkout.url, payment: updated } });
  } catch (err) {
    console.error("[payments/checkout]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// POST /api/payments/:id/manual — ADMIN (espèces/virement + justificatif)
// ------------------------------------------------------------
const manualSchema = z.object({ method: z.enum(["ESPECES", "VIREMENT"]), note: z.string().min(3).max(2000) });

paymentsRouter.post("/payments/:id/manual", requireAuth, requireRole(ROLES.ADMIN), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const parsed = manualSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Méthode et justificatif requis", parsed.error.flatten());
    const payment = await prisma.projectPayment.findUnique({ where: { id: req.params.id }, include: { project: true } });
    if (!payment || payment.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Paiement introuvable");
    if (payment.status !== "PENDING") return error(res, 409, "NOT_PENDING", `Paiement ${payment.status}`);
    const updated = await prisma.$transaction(async (tx) => {
      const p = await tx.projectPayment.update({
        where: { id: payment.id },
        data: { status: "PAID", method: parsed.data.method, manualNote: parsed.data.note, paidAt: new Date() },
      });
      await auditLog(tx, { projectId: payment.projectId, actorId: user.sub, action: "payment.manual", meta: { amount: p.amount, method: parsed.data.method, note: parsed.data.note }, ip: clientIp(req) });
      await enqueueEvent(tx, "payment.paid", { projectId: payment.projectId, reference: payment.project.reference, amount: p.amount, method: parsed.data.method, manual: true });
      return p;
    });
    return res.json({ ok: true, data: updated });
  } catch (err) {
    console.error("[payments/manual]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// POST /api/webhooks/fedapay — signature sur corps brut, dédoublonnage,
// confirmation par appel API avant PAID (spec §9)
// ------------------------------------------------------------
fedapayWebhookRouter.post("/", async (req: Request, res: Response) => {
  try {
    const raw = (req as unknown as { rawBody?: string }).rawBody || JSON.stringify(req.body);
    const secret = process.env.FEDAPAY_WEBHOOK_SECRET;
    if (secret) {
      const header = String(req.headers["x-fedapay-signature"] || "");
      const m = header.match(/t=([0-9]+),s=([0-9a-f]+)/);
      const ok = m ? hmacVerify(secret, raw, m[1], m[2]) : false;
      if (!ok) return error(res, 401, "BAD_SIGNATURE", "Signature webhook invalide");
    }

    const body = req.body as { event?: string; type?: string; data?: { id?: string | number; status?: string; amount?: number } };
    const eventId = String(body?.data?.id ?? body?.event ?? Date.now());
    const provider = "FEDAPAY";

    // Enregistrement AVANT traitement ; doublon ignoré
    const created = await prisma.webhookEvent.create({ data: { provider, eventId, payload: body as never } }).catch(() => null);
    if (!created) return res.json({ ok: true, duplicate: true });

    const status = body?.data?.status;
    if (status !== "completed" && status !== "approved") {
      await prisma.webhookEvent.update({ where: { id: created.id }, data: { processedAt: new Date() } });
      return res.json({ ok: true, ignored: status });
    }

    const payment = await prisma.projectPayment.findFirst({ where: { providerRef: eventId }, include: { project: true } });
    if (!payment) {
      await prisma.webhookEvent.update({ where: { id: created.id }, data: { processedAt: new Date() } });
      return res.json({ ok: true, unmatched: eventId });
    }

    // Confirmation par appel API — le webhook seul ne fait pas foi
    const tx = await verifyTransaction(eventId);
    const confirmed = tx.status === "completed" && tx.amount === payment.amount && tx.currency === "XOF";

    await prisma.$transaction(async (t) => {
      if (confirmed && payment.status === "PENDING") {
        await t.projectPayment.update({ where: { id: payment.id }, data: { status: "PAID", paidAt: new Date(), method: "FEDAPAY" } });
        await t.auditLog.create({ data: { projectId: payment.projectId, action: "payment.paid", meta: { amount: payment.amount, providerRef: eventId }, ip: clientIp(req) } });
        await t.outboxEvent.create({ data: { type: "payment.paid", payload: { projectId: payment.projectId, reference: payment.project.reference, amount: payment.amount, method: "FEDAPAY" } as never } });
      }
      await t.webhookEvent.update({ where: { id: created.id }, data: { processedAt: new Date() } });
    });
    return res.json({ ok: true, confirmed });
  } catch (err) {
    console.error("[webhooks/fedapay]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});
