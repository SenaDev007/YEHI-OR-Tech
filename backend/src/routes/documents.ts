import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { createHash } from "crypto";
import { prisma } from "../lib/prisma";
import { getSessionUser, requireAuth, requireRole, error, ROLES } from "../lib/rbac";
import { clientIp, rateLimit } from "../lib/rate-limit";
import { auditLog, enqueueEvent } from "../lib/audit";
import { DOCUMENT_KINDS, type DocumentKind } from "../lib/workflow";
import { loadProjectFor } from "./projects";
import { renderPdf } from "../lib/pdf";

export const documentsRouter = Router();
export const decisionsRouter = Router();

const staff = (role: string) => role === ROLES.ADMIN || role === ROLES.PM;

const immuable = (status: string) => status === "APPROVED" || status === "SUPERSEDED";

function hashContent(contentMd: string): string {
  return createHash("sha256").update(contentMd, "utf8").digest("hex");
}

// ------------------------------------------------------------
// GET /api/projects/:id/documents
// ------------------------------------------------------------
documentsRouter.get("/projects/:id/documents", requireAuth, async (req: Request, res: Response) => {
  try {
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const docs = await prisma.projectDocument.findMany({
      where: { projectId: req.params.id },
      include: { author: { select: { name: true } }, approvals: { include: { user: { select: { name: true, role: true } } }, orderBy: { createdAt: "desc" } } },
      orderBy: [{ kind: "asc" }, { version: "desc" }],
    });
    const user = getSessionUser(req);
    const visible = user.role === ROLES.CLIENT ? docs.filter((d) => ["SHARED", "APPROVED", "SUPERSEDED"].includes(d.status)) : docs;
    return res.json({ ok: true, data: visible });
  } catch (err) {
    console.error("[documents/list]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// POST /api/projects/:id/documents
// ------------------------------------------------------------
const createDocSchema = z.object({
  kind: z.enum(DOCUMENT_KINDS),
  contentMd: z.string().max(200_000),
  contentJson: z.unknown().optional(),
});

documentsRouter.post("/projects/:id/documents", requireAuth, requireRole(ROLES.ADMIN, ROLES.PM), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const parsed = createDocSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);

    const version = (await prisma.projectDocument.count({ where: { projectId: project!.id, kind: parsed.data.kind } })) + 1;
    const doc = await prisma.$transaction(async (tx) => {
      const d = await tx.projectDocument.create({
        data: {
          projectId: project!.id,
          kind: parsed.data.kind,
          version,
          contentMd: parsed.data.contentMd,
          contentJson: (parsed.data.contentJson ?? undefined) as never,
          source: "HUMAN",
          authorId: user.sub,
        },
      });
      await auditLog(tx, { projectId: project!.id, actorId: user.sub, action: "document.created", meta: { kind: d.kind, version }, ip: clientIp(req) });
      return d;
    });
    return res.status(201).json({ ok: true, data: doc });
  } catch (err) {
    console.error("[documents/create]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// PATCH /api/documents/:id — éditable seulement DRAFT/IN_REVIEW
// ------------------------------------------------------------
const patchDocSchema = z.object({
  contentMd: z.string().max(200_000).optional(),
  contentJson: z.unknown().optional(),
  status: z.enum(["DRAFT", "IN_REVIEW"]).optional(),
});

documentsRouter.patch("/documents/:id", requireAuth, requireRole(ROLES.ADMIN, ROLES.PM), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const doc = await prisma.projectDocument.findUnique({ where: { id: req.params.id }, include: { project: true } });
    if (!doc || doc.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Document introuvable");
    if (immuable(doc.status)) return error(res, 409, "IMMUTABLE", "Un document approuvé est immuable — créez une nouvelle version");
    if (doc.status === "SHARED" && !parsedStatusToDraft(req.body)) {
      return error(res, 409, "SHARED_LOCKED", "Document partagé au client : utilisez une nouvelle version après décision");
    }
    const parsed = patchDocSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());
    const updated = await prisma.$transaction(async (tx) => {
      const d = await tx.projectDocument.update({
        where: { id: doc.id },
        data: { ...(parsed.data.contentMd !== undefined ? { contentMd: parsed.data.contentMd } : {}), ...(parsed.data.contentJson !== undefined ? { contentJson: (parsed.data.contentJson ?? undefined) as never } : {}), ...(parsed.data.status ? { status: parsed.data.status } : {}) },
      });
      await auditLog(tx, { projectId: doc.projectId, actorId: user.sub, action: "document.updated", meta: { kind: d.kind, version: d.version, fields: Object.keys(parsed.data) }, ip: clientIp(req) });
      return d;
    });
    return res.json({ ok: true, data: updated });
  } catch (err) {
    console.error("[documents/patch]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

function parsedStatusToDraft(_body: unknown): boolean {
  const b = _body as { status?: string };
  return b?.status === "DRAFT";
}

// ------------------------------------------------------------
// POST /api/documents/:id/share
// ------------------------------------------------------------
documentsRouter.post("/documents/:id/share", requireAuth, requireRole(ROLES.ADMIN, ROLES.PM), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const doc = await prisma.projectDocument.findUnique({ where: { id: req.params.id }, include: { project: { include: { customer: true } } } });
    if (!doc || doc.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Document introuvable");
    if (immuable(doc.status)) return error(res, 409, "IMMUTABLE", "Document déjà approuvé");
    const updated = await prisma.$transaction(async (tx) => {
      const d = await tx.projectDocument.update({ where: { id: doc.id }, data: { status: "SHARED", sharedAt: new Date() } });
      await auditLog(tx, { projectId: doc.projectId, actorId: user.sub, action: "document.shared", meta: { kind: d.kind, version: d.version }, ip: clientIp(req) });
      await enqueueEvent(tx, "document.shared", { projectId: doc.projectId, reference: doc.project.reference, kind: d.kind, version: d.version, clientEmail: doc.project.customer.email });
      return d;
    });
    return res.json({ ok: true, data: updated });
  } catch (err) {
    console.error("[documents/share]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// POST /api/documents/:id/decision {decision, comment} — CLIENT (ou PM pour DESIGN)
// ------------------------------------------------------------
const decisionSchema = z.object({ decision: z.enum(["APPROVE", "REJECT"]), comment: z.string().max(2000).optional() });

async function handleDecision(req: Request, res: Response) {
  try {
    const user = getSessionUser(req);
    const parsed = decisionSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Décision requise", parsed.error.flatten());
    const doc = await prisma.projectDocument.findUnique({ where: { id: req.params.id }, include: { project: { include: { customer: true } } } });
    if (!doc || doc.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Document introuvable");

    const isClient = user.role === ROLES.CLIENT;
    const isStaff = staff(user.role);
    if (!isClient && !isStaff) return error(res, 403, "FORBIDDEN", "Accès refusé");
    if (isClient && doc.project.customer.userId !== user.sub) return error(res, 404, "NOT_FOUND", "Document introuvable");
    if (isClient && doc.status !== "SHARED") return error(res, 409, "NOT_SHARED", "Ce document ne vous est pas destiné ou a déjà été traité");
    // Un document APPROVED est immuable — mais un staff peut y adjoindre sa
    // validation (table approvals append-only) sans rouvrir le document.
    const staffReApproval = isStaff && doc.status === "APPROVED" && parsed.data.decision === "APPROVE";
    if (immuable(doc.status) && !staffReApproval) return error(res, 409, "IMMUTABLE", "Décision déjà enregistrée — utilisez une nouvelle version");

    const contentHash = hashContent(doc.contentMd);
    const updated = await prisma.$transaction(async (tx) => {
      const approve = parsed.data.decision === "APPROVE";
      const d = await tx.projectDocument.update({
        where: { id: doc.id },
        data: { status: approve ? "APPROVED" : "REJECTED" },
      });
      if (approve) {
        // Les versions antérieures du même kind passent SUPERSEDED
        await tx.projectDocument.updateMany({
          where: { projectId: doc.projectId, kind: doc.kind, version: { lt: doc.version } },
          data: { status: "SUPERSEDED" },
        });
      }
      await tx.projectApproval.create({
        data: {
          documentId: doc.id,
          userId: user.sub,
          decision: parsed.data.decision,
          comment: parsed.data.comment,
          contentHash,
          ip: clientIp(req),
        },
      });
      await auditLog(tx, { projectId: doc.projectId, actorId: user.sub, action: "document.decided", meta: { kind: d.kind, version: d.version, decision: parsed.data.decision }, ip: clientIp(req) });
      await enqueueEvent(tx, "document.decided", { projectId: doc.projectId, reference: doc.project.reference, kind: d.kind, version: d.version, decision: parsed.data.decision });
      return d;
    });
    return res.json({ ok: true, data: updated });
  } catch (err) {
    console.error("[documents/decision]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
}

// Route client (portail) et route staff
decisionsRouter.post("/documents/:id/decision", requireAuth, async (req: Request, res: Response) => handleDecision(req, res));
documentsRouter.post("/documents/:id/decision", requireAuth, async (req: Request, res: Response) => handleDecision(req, res));

// ------------------------------------------------------------
// POST /api/documents/:id/new-version
// ------------------------------------------------------------
documentsRouter.post("/documents/:id/new-version", requireAuth, requireRole(ROLES.ADMIN, ROLES.PM), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const doc = await prisma.projectDocument.findUnique({ where: { id: req.params.id }, include: { project: true } });
    if (!doc || doc.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Document introuvable");
    const version = (await prisma.projectDocument.count({ where: { projectId: doc.projectId, kind: doc.kind } })) + 1;
    const created = await prisma.$transaction(async (tx) => {
      const d = await tx.projectDocument.create({
        data: {
          projectId: doc.projectId,
          kind: doc.kind,
          version,
          contentMd: doc.contentMd,
          contentJson: (doc.contentJson ?? undefined) as never,
          source: doc.source,
          authorId: user.sub,
        },
      });
      await auditLog(tx, { projectId: doc.projectId, actorId: user.sub, action: "document.new-version", meta: { kind: d.kind, from: doc.version, to: version }, ip: clientIp(req) });
      return d;
    });
    return res.status(201).json({ ok: true, data: created });
  } catch (err) {
    console.error("[documents/new-version]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// GET /api/documents/:id/pdf
// ------------------------------------------------------------
documentsRouter.get("/documents/:id/pdf", requireAuth, async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const doc = await prisma.projectDocument.findUnique({ where: { id: req.params.id }, include: { project: { include: { customer: true } } } });
    if (!doc || doc.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Document introuvable");
    if (user.role === ROLES.CLIENT && (doc.project.customer.userId !== user.sub || !["SHARED", "APPROVED", "SUPERSEDED"].includes(doc.status))) {
      return error(res, 404, "NOT_FOUND", "Document introuvable");
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${doc.kind}-v${doc.version}.pdf"`);
    renderPdf(res, {
      title: doc.kind,
      reference: doc.project.reference,
      version: doc.version,
      date: doc.updatedAt,
      markdown: doc.contentMd,
    });
  } catch (err) {
    console.error("[documents/pdf]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// Historique des versions d'un kind
// ------------------------------------------------------------
documentsRouter.get("/projects/:id/documents/:kind/versions", requireAuth, async (req: Request, res: Response) => {
  try {
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const kind = req.params.kind as DocumentKind;
    if (!(DOCUMENT_KINDS as readonly string[]).includes(kind)) return error(res, 400, "VALIDATION", "Kind invalide");
    const docs = await prisma.projectDocument.findMany({
      where: { projectId: project!.id, kind },
      orderBy: { version: "desc" },
      select: { id: true, version: true, status: true, source: true, createdAt: true, updatedAt: true, authorId: true, sharedAt: true },
    });
    return res.json({ ok: true, data: docs });
  } catch (err) {
    console.error("[documents/versions]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});
