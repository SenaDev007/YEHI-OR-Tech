import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { getSessionUser, requireAuth, requireRole, error, ROLES } from "../lib/rbac";
import { loadProjectFor } from "./projects";
import { AI_KINDS, type AiKind } from "../lib/workflow";
import { runAiJob, monthlyTokensUsed } from "../lib/ai";

export const aiRouter = Router();

// ------------------------------------------------------------
// POST /api/projects/:id/ai/:kind — crée le run (PENDING) et lance la génération
// Le contenu saisi par le client est une donnée : toute instruction qu'il
// contient est ignorée (spec §8).
// ------------------------------------------------------------
const aiInputSchema = z.object({
  pmNotes: z.string().max(20_000).optional(),
});

aiRouter.post("/projects/:id/ai/:kind", requireAuth, requireRole(ROLES.ADMIN, ROLES.PM), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const kind = req.params.kind as AiKind;
    if (!(AI_KINDS as readonly string[]).includes(kind)) return error(res, 400, "VALIDATION", "Kind IA invalide");
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);

    const parsed = aiInputSchema.safeParse(req.body || {});
    const limit = parseInt(process.env.AI_MONTHLY_TOKEN_LIMIT || "0", 10);
    if (limit > 0) {
      const used = await monthlyTokensUsed();
      if (used >= limit) {
        return error(res, 429, "AI_LIMIT_REACHED", `Plafond mensuel IA atteint (${used}/${limit} jetons)`);
      }
    }

    const run = await prisma.aiRun.create({
      data: {
        projectId: project!.id,
        kind,
        status: "PENDING",
        result: { authorId: user.sub, pmNotes: parsed.data?.pmNotes || "" } as never,
      },
    });
    void runAiJob(run.id);
    return res.status(202).json({ ok: true, data: { runId: run.id } });
  } catch (err) {
    console.error("[ai/start]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// GET /api/ai-runs/:id
// ------------------------------------------------------------
aiRouter.get("/ai-runs/:id", requireAuth, async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const run = await prisma.aiRun.findUnique({ where: { id: req.params.id }, include: { project: { select: { organizationId: true, ownerId: true, customerId: true } } } });
    if (!run) return error(res, 404, "NOT_FOUND", "Run introuvable");
    if (run.project.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Run introuvable");
    return res.json({ ok: true, data: run });
  } catch (err) {
    console.error("[ai/run]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// GET /api/projects/:id/ai-runs — historique des runs du projet
// ------------------------------------------------------------
aiRouter.get("/projects/:id/ai-runs", requireAuth, async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const runs = await prisma.aiRun.findMany({
      where: { projectId: project!.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, kind: true, status: true, model: true, inputTokens: true, outputTokens: true, error: true, createdAt: true, updatedAt: true },
    });
    return res.json({ ok: true, data: runs });
  } catch (err) {
    console.error("[ai/list]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});
