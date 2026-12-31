import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { getSessionUser, requireAuth, requireRole, error, ROLES } from "../lib/rbac";
import { clientIp } from "../lib/rate-limit";
import { auditLog, enqueueEvent } from "../lib/audit";
import { loadProjectFor } from "./projects";
import { TASK_STATUSES, ISSUE_SEVERITIES } from "../lib/workflow";

export const tasksRouter = Router();
export const testCasesRouter = Router();
export const issuesRouter = Router();
export const checklistRouter = Router();
export const commentsRouter = Router();

const staffOnly = requireRole(ROLES.ADMIN, ROLES.PM);

// ============================================================
// TÂCHES
// ============================================================
const taskSchema = z.object({
  lot: z.string().max(80).default("GENERAL"),
  title: z.string().min(2).max(200),
  description: z.string().max(5000).optional(),
  status: z.enum(TASK_STATUSES).default("TODO"),
  estimateDays: z.number().nonnegative().optional(),
  position: z.number().int().default(0),
});

tasksRouter.post("/projects/:id/tasks", requireAuth, staffOnly, async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const parsed = taskSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const task = await prisma.projectTask.create({ data: { projectId: project!.id, lot: parsed.data.lot, title: parsed.data.title, description: parsed.data.description, status: parsed.data.status, estimateDays: parsed.data.estimateDays, position: parsed.data.position } });
    await auditLog(prisma, { projectId: project!.id, actorId: user.sub, action: "task.created", meta: { title: task.title } });
    return res.status(201).json({ ok: true, data: task });
  } catch (err) {
    console.error("[tasks/create]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

tasksRouter.get("/projects/:id/tasks", requireAuth, async (req: Request, res: Response) => {
  try {
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const tasks = await prisma.projectTask.findMany({ where: { projectId: req.params.id }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
    return res.json({ ok: true, data: tasks });
  } catch (err) {
    console.error("[tasks/list]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

const taskPatchSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  description: z.string().max(5000).nullable().optional(),
  status: z.enum(TASK_STATUSES).optional(),
  estimateDays: z.number().nonnegative().nullable().optional(),
  position: z.number().int().optional(),
  lot: z.string().max(80).optional(),
});

tasksRouter.patch("/tasks/:id", requireAuth, staffOnly, async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const parsed = taskPatchSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());
    const task = await prisma.projectTask.findUnique({ where: { id: req.params.id }, include: { project: true } });
    if (!task || task.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Tâche introuvable");
    if (user.role === ROLES.PM && task.project.ownerId !== user.sub) return error(res, 404, "NOT_FOUND", "Tâche introuvable");
    const updated = await prisma.projectTask.update({ where: { id: task.id }, data: parsed.data });
    return res.json({ ok: true, data: updated });
  } catch (err) {
    console.error("[tasks/patch]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

tasksRouter.delete("/tasks/:id", requireAuth, staffOnly, async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const task = await prisma.projectTask.findUnique({ where: { id: req.params.id }, include: { project: true } });
    if (!task || task.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Tâche introuvable");
    if (user.role === ROLES.PM && task.project.ownerId !== user.sub) return error(res, 404, "NOT_FOUND", "Tâche introuvable");
    await prisma.projectTask.delete({ where: { id: task.id } });
    return res.json({ ok: true });
  } catch (err) {
    console.error("[tasks/delete]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ============================================================
// CAS DE TEST
// ============================================================
const testCaseSchema = z.object({
  title: z.string().min(2).max(200),
  steps: z.string().min(2).max(5000),
  expected: z.string().min(2).max(2000),
});

testCasesRouter.post("/projects/:id/test-cases", requireAuth, staffOnly, async (req: Request, res: Response) => {
  try {
    const parsed = testCaseSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const tc = await prisma.testCase.create({ data: { projectId: project!.id, title: parsed.data.title, steps: parsed.data.steps, expected: parsed.data.expected } });
    return res.status(201).json({ ok: true, data: tc });
  } catch (err) {
    console.error("[test-cases/create]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

testCasesRouter.get("/projects/:id/test-cases", requireAuth, async (req: Request, res: Response) => {
  try {
    const { errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const cases = await prisma.testCase.findMany({ where: { projectId: req.params.id }, orderBy: { createdAt: "asc" }, include: { issues: true } });
    return res.json({ ok: true, data: cases });
  } catch (err) {
    console.error("[test-cases/list]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

const tcPatchSchema = z.object({ result: z.enum(["PASS", "FAIL", "BLOCKED"]).nullable().optional(), title: z.string().min(2).max(200).optional(), steps: z.string().optional(), expected: z.string().optional() });

testCasesRouter.patch("/test-cases/:id", requireAuth, staffOnly, async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const parsed = tcPatchSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());
    const tc = await prisma.testCase.findUnique({ where: { id: req.params.id }, include: { project: true } });
    if (!tc || tc.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Cas de test introuvable");
    const updated = await prisma.testCase.update({ where: { id: tc.id }, data: parsed.data });
    return res.json({ ok: true, data: updated });
  } catch (err) {
    console.error("[test-cases/patch]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ============================================================
// ANOMALIES — BLOCKING bloque ACCEPTANCE
// ============================================================
const issueSchema = z.object({
  testCaseId: z.string().optional(),
  title: z.string().min(2).max(200),
  severity: z.enum(ISSUE_SEVERITIES).default("MINOR"),
});

issuesRouter.post("/projects/:id/issues", requireAuth, staffOnly, async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const parsed = issueSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const issue = await prisma.$transaction(async (tx) => {
      const i = await tx.projectIssue.create({
        data: {
          projectId: project!.id,
          testCaseId: parsed.data.testCaseId || null,
          title: parsed.data.title,
          severity: parsed.data.severity,
        },
      });
      if (i.severity === "BLOCKING") {
        await enqueueEvent(tx, "issue.blocking", { projectId: project!.id, reference: project!.reference, title: i.title });
      }
      await auditLog(tx, { projectId: project!.id, actorId: user.sub, action: "issue.created", meta: { title: i.title, severity: i.severity }, ip: clientIp(req) });
      return i;
    });
    return res.status(201).json({ ok: true, data: issue });
  } catch (err) {
    console.error("[issues/create]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

issuesRouter.get("/projects/:id/issues", requireAuth, async (req: Request, res: Response) => {
  try {
    const { errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const issues = await prisma.projectIssue.findMany({ where: { projectId: req.params.id }, orderBy: { createdAt: "desc" } });
    return res.json({ ok: true, data: issues });
  } catch (err) {
    console.error("[issues/list]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

const issuePatchSchema = z.object({ status: z.enum(["OPEN", "RESOLVED"]).optional(), severity: z.enum(ISSUE_SEVERITIES).optional() });

issuesRouter.patch("/issues/:id", requireAuth, staffOnly, async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const parsed = issuePatchSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());
    const issue = await prisma.projectIssue.findUnique({ where: { id: req.params.id }, include: { project: true } });
    if (!issue || issue.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Anomalie introuvable");
    const updated = await prisma.projectIssue.update({ where: { id: issue.id }, data: parsed.data });
    return res.json({ ok: true, data: updated });
  } catch (err) {
    console.error("[issues/patch]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ============================================================
// CHECKLIST DE REMISE
// ============================================================
const checklistSchema = z.object({ stage: z.string().default("DELIVERY"), label: z.string().min(2).max(200) });

checklistRouter.get("/projects/:id/checklist", requireAuth, async (req: Request, res: Response) => {
  try {
    const { errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const items = await prisma.checklistItem.findMany({ where: { projectId: req.params.id }, orderBy: { createdAt: "asc" } });
    return res.json({ ok: true, data: items });
  } catch (err) {
    console.error("[checklist/list]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

checklistRouter.post("/projects/:id/checklist", requireAuth, staffOnly, async (req: Request, res: Response) => {
  try {
    const parsed = checklistSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const item = await prisma.checklistItem.create({ data: { projectId: project!.id, stage: parsed.data.stage, label: parsed.data.label } });
    return res.status(201).json({ ok: true, data: item });
  } catch (err) {
    console.error("[checklist/create]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

const checklistPatchSchema = z.object({ done: z.boolean().optional(), label: z.string().min(2).max(200).optional() });

checklistRouter.patch("/checklist/:id", requireAuth, staffOnly, async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const parsed = checklistPatchSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Données invalides", parsed.error.flatten());
    const item = await prisma.checklistItem.findUnique({ where: { id: req.params.id }, include: { project: true } });
    if (!item || item.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Point introuvable");
    const updated = await prisma.checklistItem.update({
      where: { id: item.id },
      data: { ...parsed.data, doneBy: parsed.data.done === undefined ? undefined : parsed.data.done ? user.sub : null },
    });
    return res.json({ ok: true, data: updated });
  } catch (err) {
    console.error("[checklist/patch]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ============================================================
// MESSAGES
// ============================================================
const commentSchema = z.object({
  documentId: z.string().optional(),
  body: z.string().min(1).max(5000),
  internal: z.boolean().default(false),
});

commentsRouter.get("/projects/:id/comments", requireAuth, async (req: Request, res: Response) => {
  try {
    const { errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const comments = await prisma.projectComment.findMany({
      where: { projectId: req.params.id },
      include: { author: { select: { name: true, role: true } } },
      orderBy: { createdAt: "asc" },
    });
    return res.json({ ok: true, data: comments });
  } catch (err) {
    console.error("[comments/list]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

commentsRouter.post("/projects/:id/comments", requireAuth, async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const parsed = commentSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Message requis", parsed.error.flatten());
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const isStaff = user.role === ROLES.ADMIN || user.role === ROLES.PM;
    if (!isStaff && parsed.data.internal) return error(res, 403, "FORBIDDEN", "Notes internes réservées à l'équipe");
    const comment = await prisma.projectComment.create({
      data: {
        projectId: project!.id,
        documentId: parsed.data.documentId || null,
        authorId: user.sub,
        authorRole: isStaff ? (user.role === ROLES.ADMIN ? "ADMIN" : "PM") : "CLIENT",
        body: parsed.data.body,
        internal: isStaff ? parsed.data.internal : false,
      },
    });
    return res.status(201).json({ ok: true, data: comment });
  } catch (err) {
    console.error("[comments/create]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});
