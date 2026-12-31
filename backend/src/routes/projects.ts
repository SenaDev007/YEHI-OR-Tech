import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { getSessionUser, requireAuth, requireRole, error, ROLES } from "../lib/rbac";
import { clientIp, rateLimit } from "../lib/rate-limit";
import { auditLog, enqueueEvent } from "../lib/audit";
import {
  STAGES, PROJECT_TYPES, PROJECT_STATUSES, missingAdvanceConditions, nextStage,
  type WorkflowProjectShape, type Stage, type ProjectType,
} from "../lib/workflow";

export const projectsRouter = Router();

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------
export type FullProject = NonNullable<Awaited<ReturnType<typeof loadProjectRaw>>>;

async function loadProjectRaw(projectId: string) {
  return prisma.project.findUnique({
    where: { id: projectId },
    include: {
      customer: true,
      owner: { select: { id: true, name: true, email: true } },
      stages: { orderBy: { createdAt: "asc" } },
      documents: { orderBy: [{ kind: "asc" }, { version: "asc" }] },
      quotes: { orderBy: [{ version: "asc" }], include: { lines: true } },
      payments: { orderBy: { createdAt: "asc" } },
      tasks: { orderBy: [{ position: "asc" }] },
      issues: true,
      testCases: true,
      checklist: true,
      comments: { orderBy: { createdAt: "asc" }, include: { author: { select: { name: true, role: true } } } },
      auditLogs: { orderBy: { createdAt: "desc" }, take: 200, include: { actor: { select: { name: true } } } },
    },
  });
}

/** Charge le projet en vérifiant la propriété (spec §2 : autre client → 404). */
export async function loadProjectFor(projectId: string, req: Request): Promise<{ project?: FullProject; errorResponse?: { status: number; body: unknown } }> {
  const user = getSessionUser(req);
  const project = await loadProjectRaw(projectId);
  if (!project || project.organizationId !== user.organizationId) return { errorResponse: { status: 404, body: { ok: false, code: "NOT_FOUND", message: "Projet introuvable" } } };
  if (user.role === ROLES.CLIENT) {
    if (project.customer.userId !== user.sub) return { errorResponse: { status: 404, body: { ok: false, code: "NOT_FOUND", message: "Projet introuvable" } } };
    // Le client ne voit que les éléments partagés
    project.documents = project.documents.filter((d) => ["SHARED", "APPROVED", "SUPERSEDED"].includes(d.status));
    project.comments = project.comments.filter((c) => !c.internal);
  } else if (user.role === ROLES.PM) {
    if (project.ownerId !== user.sub) return { errorResponse: { status: 404, body: { ok: false, code: "NOT_FOUND", message: "Projet introuvable" } } };
  }
  return { project };
}

export function toWorkflowShape(p: FullProject): WorkflowProjectShape {
  return {
    id: p.id,
    type: p.type as ProjectType,
    currentStage: p.currentStage as Stage,
    status: p.status,
    problem: p.problem,
    decisionMaker: p.decisionMaker,
    budget: p.budget,
    deadline: p.deadline,
    stages: p.stages.map((s) => ({ code: s.code, status: s.status, forcedReason: s.forcedReason })),
    documents: p.documents.map((d) => ({ kind: d.kind, version: d.version, status: d.status, approvedByRoles: [] as string[] })),
    quotes: p.quotes.map((q) => ({ version: q.version, status: q.status })),
    contractAcceptedAt: p.quotes.find((q) => q.contractAcceptedAt)?.contractAcceptedAt ?? null,
    payments: p.payments.map((pm) => ({ milestone: pm.milestone, status: pm.status, amount: pm.amount })),
    tasks: p.tasks.map((t) => ({ status: t.status })),
    issues: p.issues.map((i) => ({ severity: i.severity, status: i.status })),
    checklist: p.checklist.map((c) => ({ stage: c.stage, done: c.done })),
    qualificationDecision: null, // renseigné par le caller via qualificationDecisionOf()
  };
}

/** Décision de qualification : AuditLog action=qualification.decided, meta {decision} */
export async function qualificationDecisionOf(projectId: string): Promise<string | null> {
  const log = await prisma.auditLog.findFirst({
    where: { projectId, action: "qualification.decided" },
    orderBy: { createdAt: "desc" },
  });
  const decision = (log?.meta as { decision?: string } | null)?.decision;
  return decision || null;
}

export async function buildWorkflowShape(p: FullProject): Promise<WorkflowProjectShape> {
  const shape = toWorkflowShape(p);
  shape.qualificationDecision = await qualificationDecisionOf(p.id);
  // Rôle du dernier approbateur pour chaque kind approuvé
  const kindApprovals: Array<{ kind: string; role: string; version: number }> = await prisma.$queryRaw`
    SELECT d.kind, d.version, u.role FROM "documents" d
    JOIN "approvals" a ON a."documentId" = d.id
    JOIN "User" u ON u.id = a."userId"
    WHERE d."projectId" = ${p.id} AND a.decision = 'APPROVE'
  `;
  for (const d of shape.documents) {
    d.approvedByRoles = kindApprovals.filter((k) => k.kind === d.kind && k.version === d.version).map((k) => k.role);
  }
  return shape;
}

export async function generateReference(): Promise<string> {
  await prisma.$executeRawUnsafe(`CREATE SEQUENCE IF NOT EXISTS project_reference_seq START 1`);
  const rows = (await prisma.$queryRawUnsafe(`SELECT nextval('project_reference_seq') AS v`)) as Array<{ v: bigint | number }>;
  const n = Number(rows[0].v);
  return `YOT-${new Date().getFullYear()}-${String(n).padStart(4, "0")}`;
}

// ------------------------------------------------------------
// GET /api/projects — liste paginée + filtres
// ------------------------------------------------------------
projectsRouter.get("/", requireAuth, requireRole(ROLES.ADMIN, ROLES.PM), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || "20"), 10) || 20));
    const type = req.query.type ? String(req.query.type) : undefined;
    const status = req.query.status ? String(req.query.status) : undefined;
    const stage = req.query.stage ? String(req.query.stage) : undefined;
    const ownerId = req.query.owner ? String(req.query.owner) : undefined;
    const search = req.query.search ? String(req.query.search) : undefined;

    const where: Record<string, unknown> = { organizationId: user.organizationId };
    if (user.role === ROLES.PM) where.ownerId = user.sub;
    if (type && (PROJECT_TYPES as readonly string[]).includes(type)) where.type = type;
    if (status && (PROJECT_STATUSES as readonly string[]).includes(status)) where.status = status;
    if (stage && STAGES.includes(stage as Stage)) where.currentStage = stage;
    if (ownerId) where.ownerId = ownerId;
    if (search) where.OR = [{ title: { contains: search, mode: "insensitive" } }, { reference: { contains: search, mode: "insensitive" } }];

    const [total, rows] = await Promise.all([
      prisma.project.count({ where }),
      prisma.project.findMany({
        where,
        include: {
          customer: { select: { name: true } },
          owner: { select: { name: true } },
          stages: { select: { code: true, status: true } },
          payments: { where: { status: "PENDING" }, select: { amount: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return res.json({
      ok: true,
      data: rows.map((p) => ({
        id: p.id, reference: p.reference, type: p.type, title: p.title, status: p.status,
        currentStage: p.currentStage, budget: p.budget, deadline: p.deadline, updatedAt: p.updatedAt,
        customer: p.customer, owner: p.owner,
        pendingPayments: p.payments.reduce((s, x) => s + x.amount, 0),
      })),
      meta: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    console.error("[projects/list]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// GET /api/projects/dashboard — par étape, bloqués, paiements en attente
// ------------------------------------------------------------
projectsRouter.get("/dashboard", requireAuth, requireRole(ROLES.ADMIN, ROLES.PM), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const where: Record<string, unknown> = { organizationId: user.organizationId };
    if (user.role === ROLES.PM) where.ownerId = user.sub;
    const projects = await prisma.project.findMany({
      where,
      include: {
        stages: true, payments: true, customer: { select: { name: true } },
        documents: { where: { status: "SHARED" }, select: { id: true } },
        quotes: { where: { status: "SENT" }, select: { id: true } },
      },
    });

    const byStage: Record<string, number> = {};
    for (const s of STAGES) byStage[s] = 0;
    const blocked: Array<{ id: string; reference: string; title: string; reason: string }> = [];
    let pendingPaymentsTotal = 0;
    const pendingPayments: Array<{ projectId: string; reference: string; title: string; amount: number; customer: string }> = [];

    for (const p of projects) {
      byStage[p.currentStage] = (byStage[p.currentStage] || 0) + 1;
      const waiting = p.stages.some((s) => s.code === p.currentStage && s.status === "WAITING_CLIENT");
      if (waiting) blocked.push({ id: p.id, reference: p.reference, title: p.title, reason: `En attente client sur ${p.currentStage}` });
      else if (p.documents.length > 0 || p.quotes.length > 0) blocked.push({ id: p.id, reference: p.reference, title: p.title, reason: p.quotes.length > 0 ? "Devis en attente de décision" : "Document en attente d'approbation" });
      const pend = p.payments.filter((x) => x.status === "PENDING");
      for (const x of pend) {
        pendingPaymentsTotal += x.amount;
        pendingPayments.push({ projectId: p.id, reference: p.reference, title: p.title, amount: x.amount, customer: p.customer.name });
      }
    }

    return res.json({ ok: true, data: { total: projects.length, byStage, blocked: blocked.slice(0, 10), pendingPaymentsTotal, pendingPayments: pendingPayments.slice(0, 10) } });
  } catch (err) {
    console.error("[projects/dashboard]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// POST /api/projects
// ------------------------------------------------------------
const createSchema = z.object({
  type: z.enum(PROJECT_TYPES),
  title: z.string().min(2).max(200),
  customerId: z.string().min(1),
  problem: z.string().min(5).max(5000),
  decisionMaker: z.string().max(200).optional(),
  budget: z.number().int().positive().optional(),
  deadline: z.string().datetime().optional(),
  ownerId: z.string().optional(),
});

projectsRouter.post("/", requireAuth, requireRole(ROLES.ADMIN, ROLES.PM), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());
    const input = parsed.data;

    const customer = await prisma.customer.findUnique({ where: { id: input.customerId } });
    if (!customer || customer.organizationId !== user.organizationId) {
      return error(res, 404, "NOT_FOUND", "Client introuvable");
    }

    const reference = await generateReference();
    const project = await prisma.$transaction(async (tx) => {
      const p = await tx.project.create({
        data: {
          reference,
          type: input.type,
          title: input.title,
          problem: input.problem,
          decisionMaker: input.decisionMaker,
          budget: input.budget,
          deadline: input.deadline ? new Date(input.deadline) : null,
          customerId: input.customerId,
          ownerId: user.role === ROLES.ADMIN && input.ownerId ? input.ownerId : user.sub,
          organizationId: user.organizationId,
          currentStage: "QUALIFICATION",
          stages: {
            create: STAGES.map((code) => ({ code, status: code === "QUALIFICATION" ? "IN_PROGRESS" : "LOCKED", ...(code === "QUALIFICATION" ? { startedAt: new Date() } : {}) })),
          },
        },
      });
      await auditLog(tx, { projectId: p.id, actorId: user.sub, action: "project.created", meta: { reference }, ip: clientIp(req) });
      return p;
    });

    return res.status(201).json({ ok: true, data: project });
  } catch (err) {
    console.error("[projects/create]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// GET /api/projects/:id
// ------------------------------------------------------------
projectsRouter.get("/:id", requireAuth, async (req: Request, res: Response) => {
  try {
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const shape = await buildWorkflowShape(project!);
    const missing = project!.status === "ACTIVE" ? missingAdvanceConditions(shape) : [];
    return res.json({
      ok: true,
      data: {
        ...project,
        workflow: { missingConditions: missing, canAdvance: missing.length === 0 && project!.status === "ACTIVE" },
      },
    });
  } catch (err) {
    console.error("[projects/get]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// PATCH /api/projects/:id
// ------------------------------------------------------------
const patchSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  type: z.enum(PROJECT_TYPES).optional(),
  problem: z.string().min(5).max(5000).optional(),
  decisionMaker: z.string().max(200).nullable().optional(),
  budget: z.number().int().positive().nullable().optional(),
  deadline: z.string().datetime().nullable().optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  ownerId: z.string().optional(),
});

projectsRouter.patch("/:id", requireAuth, requireRole(ROLES.ADMIN, ROLES.PM), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());

    if (user.role !== ROLES.ADMIN && (parsed.data.status || parsed.data.ownerId !== undefined)) {
      return error(res, 403, "FORBIDDEN", "Seul un ADMIN peut changer le statut ou le responsable");
    }

    const updated = await prisma.$transaction(async (tx) => {
      const p = await tx.project.update({
        where: { id: project!.id },
        data: {
          ...parsed.data,
          deadline: parsed.data.deadline === undefined ? undefined : parsed.data.deadline ? new Date(parsed.data.deadline) : null,
          ...(parsed.data.ownerId ? { ownerId: parsed.data.ownerId } : {}),
        },
      });
      await auditLog(tx, { projectId: p.id, actorId: user.sub, action: "project.updated", meta: { fields: Object.keys(parsed.data) }, ip: clientIp(req) });
      return p;
    });
    return res.json({ ok: true, data: updated });
  } catch (err) {
    console.error("[projects/patch]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// POST /api/projects/:id/advance — transaction + verrou (spec §4)
// ------------------------------------------------------------
projectsRouter.post("/:id/advance", requireAuth, requireRole(ROLES.ADMIN, ROLES.PM), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const p = project!;

    if (p.status !== "ACTIVE") return error(res, 409, "PROJECT_NOT_ACTIVE", `Le projet est ${p.status} — avancement impossible`);

    const next = nextStage(p.currentStage as Stage);
    if (!next) return error(res, 409, "LAST_STAGE", "Dernière étape atteinte — clôture manuelle par l'ADMIN");

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "projects" WHERE id = ${p.id} FOR UPDATE`;
      const fresh = await tx.project.findUniqueOrThrow({ where: { id: p.id }, include: { stages: true } });
      const shape = await (async () => {
        const docs = await tx.projectDocument.findMany({ where: { projectId: p.id }, orderBy: [{ kind: "asc" }, { version: "asc" }] });
        const approvals = await tx.projectApproval.findMany({ where: { documentId: { in: docs.map((d) => d.id) }, decision: "APPROVE" }, include: { user: { select: { role: true } } } });
        const approvedRoles = new Map<string, string[]>();
        for (const a of approvals) {
          const list = approvedRoles.get(a.documentId) || [];
          list.push(a.user.role);
          approvedRoles.set(a.documentId, list);
        }
        const dlogs = await tx.auditLog.findFirst({ where: { projectId: p.id, action: "qualification.decided" }, orderBy: { createdAt: "desc" } });
        return {
          id: p.id, type: p.type as ProjectType, currentStage: fresh.currentStage as Stage, status: fresh.status,
          problem: p.problem, decisionMaker: p.decisionMaker, budget: p.budget, deadline: p.deadline,
          stages: fresh.stages.map((s) => ({ code: s.code, status: s.status, forcedReason: s.forcedReason })),
          documents: docs.map((d) => ({ kind: d.kind, version: d.version, status: d.status, approvedByRoles: approvedRoles.get(d.id) ?? [] })),
          quotes: (await tx.projectQuote.findMany({ where: { projectId: p.id } })).map((q) => ({ version: q.version, status: q.status })),
          contractAcceptedAt: (await tx.projectQuote.findFirst({ where: { projectId: p.id, contractAcceptedAt: { not: null } }, orderBy: { version: "desc" } }))?.contractAcceptedAt ?? null,
          payments: (await tx.projectPayment.findMany({ where: { projectId: p.id } })).map((pm) => ({ milestone: pm.milestone, status: pm.status, amount: pm.amount })),
          tasks: (await tx.projectTask.findMany({ where: { projectId: p.id } })).map((t) => ({ status: t.status })),
          issues: (await tx.projectIssue.findMany({ where: { projectId: p.id } })).map((i) => ({ severity: i.severity, status: i.status })),
          checklist: (await tx.checklistItem.findMany({ where: { projectId: p.id } })).map((c) => ({ stage: c.stage, done: c.done })),
          qualificationDecision: (dlogs?.meta as { decision?: string } | null)?.decision || null,
        } satisfies WorkflowProjectShape;
      })();

      const missing = missingAdvanceConditions(shape);
      if (missing.length > 0) return { blocked: missing };

      const now = new Date();
      await tx.projectStage.updateMany({
        where: { projectId: p.id, code: fresh.currentStage },
        data: { status: "DONE", completedAt: now },
      });
      await tx.projectStage.updateMany({
        where: { projectId: p.id, code: next },
        data: { status: "IN_PROGRESS", startedAt: now },
      });
      await tx.project.update({ where: { id: p.id }, data: { currentStage: next } });
      await auditLog(tx, { projectId: p.id, actorId: user.sub, action: "stage.changed", meta: { from: fresh.currentStage, to: next }, ip: clientIp(req) });
      await enqueueEvent(tx, "stage.changed", { projectId: p.id, reference: p.reference, from: fresh.currentStage, to: next });
      return { from: fresh.currentStage, to: next };
    }, { timeout: 30_000, maxWait: 10_000 });

    if ("blocked" in result) {
      return res.status(409).json({ ok: false, code: "CONDITIONS_MISSING", message: "Conditions non remplies pour avancer", details: result.blocked });
    }
    return res.json({ ok: true, data: result });
  } catch (err) {
    console.error("[projects/advance]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// POST /api/projects/:id/force-stage {stage, reason} — ADMIN (spec §4.4)
// Sert aussi de retour en arrière (les documents restent intacts).
// ------------------------------------------------------------
const forceSchema = z.object({
  stage: z.enum(STAGES),
  reason: z.string().min(10, "Motif de 10 caractères minimum"),
});

projectsRouter.post("/:id/force-stage", requireAuth, requireRole(ROLES.ADMIN), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const parsed = forceSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Étape et motif (10+ caractères) requis", parsed.error.flatten());
    const { stage, reason } = parsed.data;
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const p = project!;

    const targetIdx = STAGES.indexOf(stage);
    const currentIdx = STAGES.indexOf(p.currentStage as Stage);
    if (targetIdx === currentIdx) return error(res, 409, "SAME_STAGE", "Le projet est déjà à cette étape");

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "projects" WHERE id = ${p.id} FOR UPDATE`;
      const now = new Date();
      if (targetIdx > currentIdx) {
        // Forçage avant : les étapes intermédiaires sont marquées DONE avec motif
        const forced = STAGES.slice(currentIdx, targetIdx);
        await tx.projectStage.updateMany({
          where: { projectId: p.id, code: { in: [...forced] } },
          data: { status: "DONE", completedAt: now, forcedReason: reason },
        });
      } else {
        // Retour en arrière : étapes entre la cible+1 et l'actuelle repassent LOCKED
        const back = STAGES.slice(targetIdx + 1, currentIdx + 1);
        await tx.projectStage.updateMany({
          where: { projectId: p.id, code: { in: [...back] } },
          data: { status: "LOCKED", completedAt: null, startedAt: null, forcedReason: null },
        });
      }
      await tx.projectStage.updateMany({
        where: { projectId: p.id, code: stage },
        data: { status: "IN_PROGRESS", startedAt: now },
      });
      await tx.project.update({ where: { id: p.id }, data: { currentStage: stage } });
      await auditLog(tx, { projectId: p.id, actorId: user.sub, action: "stage.forced", meta: { from: p.currentStage, to: stage, reason }, ip: clientIp(req) });
      await enqueueEvent(tx, "stage.changed", { projectId: p.id, reference: p.reference, from: p.currentStage, to: stage, forced: true });
      return { from: p.currentStage, to: stage };
    }, { timeout: 30_000, maxWait: 10_000 });

    return res.json({ ok: true, data: result });
  } catch (err) {
    console.error("[projects/force]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// POST /api/projects/:id/qualification — décision de qualification (ADMIN/PM)
// ------------------------------------------------------------
const qualifSchema = z.object({ decision: z.enum(["accepte", "refuse"]), note: z.string().max(2000).optional() });

projectsRouter.post("/:id/qualification", requireAuth, requireRole(ROLES.ADMIN, ROLES.PM), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const parsed = qualifSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Décision requise", parsed.error.flatten());
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    await prisma.$transaction(async (tx) => {
      await auditLog(tx, { projectId: project!.id, actorId: user.sub, action: "qualification.decided", meta: { decision: parsed.data.decision, note: parsed.data.note }, ip: clientIp(req) });
      if (parsed.data.decision === "refuse") {
        await tx.project.update({ where: { id: project!.id }, data: { status: "CANCELLED" } });
      }
    });
    return res.json({ ok: true, data: parsed.data });
  } catch (err) {
    console.error("[projects/qualification]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// GET /api/projects/:id/timeline
// ------------------------------------------------------------
projectsRouter.get("/:id/timeline", requireAuth, async (req: Request, res: Response) => {
  try {
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const p = project!;
    const events: Array<{ at: Date; kind: string; label: string; detail?: string }> = [];
    for (const s of p.stages) {
      if (s.startedAt) events.push({ at: s.startedAt, kind: "stage.start", label: `Étape « ${s.code} » démarrée`, detail: s.forcedReason ? `Forçage : ${s.forcedReason}` : undefined });
      if (s.completedAt) events.push({ at: s.completedAt, kind: "stage.done", label: `Étape « ${s.code} » terminée` });
    }
    for (const d of p.documents) {
      if (d.sharedAt) events.push({ at: d.sharedAt, kind: "document.shared", label: `Document ${d.kind} v${d.version} partagé` });
      events.push({ at: d.createdAt, kind: "document.created", label: `Document ${d.kind} v${d.version} créé (${d.source})` });
    }
    for (const q of p.quotes) events.push({ at: q.createdAt, kind: "quote.created", label: `Devis v${q.version} — ${q.total} FCFA` });
    for (const pm of p.payments) if (pm.paidAt) events.push({ at: pm.paidAt, kind: "payment.paid", label: `Paiement ${pm.milestone} — ${pm.amount} FCFA` });
    for (const c of p.comments) events.push({ at: c.createdAt, kind: "comment", label: `Message de ${c.author?.name || "?"}` });
    for (const l of p.auditLogs) {
      if (l.action.startsWith("stage.")) events.push({ at: l.createdAt, kind: "audit", label: l.action, detail: JSON.stringify(l.meta ?? {}) });
    }
    events.sort((a, b) => b.at.getTime() - a.at.getTime());
    return res.json({ ok: true, data: events });
  } catch (err) {
    console.error("[projects/timeline]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});
