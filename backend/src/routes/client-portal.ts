import { Router, type Request, type Response } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import { signSession } from "./auth";
import { getSessionUser, requireAuth, requireRole, error, ROLES } from "../lib/rbac";
import { clientIp, rateLimit } from "../lib/rate-limit";
import { auditLog } from "../lib/audit";
import { sendMail } from "../lib/mail";
import { loadProjectFor } from "./projects";

export const clientPortalRouter = Router();

const APP_URL = process.env.APP_PUBLIC_URL || "https://yehiortech.com";

// ------------------------------------------------------------
// POST /api/client/invitations — ADMIN/PM invite un client (72 h, usage unique)
// ------------------------------------------------------------
const inviteSchema = z.object({
  email: z.string().email(),
  customerId: z.string().min(1),
});

clientPortalRouter.post("/invitations", requireAuth, requireRole(ROLES.ADMIN, ROLES.PM), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    if (!rateLimit(`invite:${clientIp(req)}`, 10, 3600_000)) return error(res, 429, "RATE_LIMITED", "Trop d'invitations — réessaie plus tard");
    const parsed = inviteSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "E-mail et client requis", parsed.error.flatten());

    const customer = await prisma.customer.findUnique({ where: { id: parsed.data.customerId } });
    if (!customer || customer.organizationId !== user.organizationId) return error(res, 404, "NOT_FOUND", "Client introuvable");

    const crypto = await import("crypto");
    const token = crypto.randomBytes(32).toString("hex");
    const invitation = await prisma.clientInvitation.create({
      data: { email: parsed.data.email.toLowerCase(), customerId: customer.id, token, expiresAt: new Date(Date.now() + 72 * 3600_000) },
    });

    const link = `${APP_URL}/client/invitation?token=${token}`;
    let emailSent = false;
    if (process.env.RESEND_API_KEY) {
      emailSent = await sendMail({
        to: parsed.data.email,
        subject: "YEHI OR Tech — Accès à votre espace client",
        html: `<p>Bonjour ${customer.name},</p><p>Vous avez accès à votre espace client YEHI OR Tech. Créez votre mot de passe ici (lien valable 72 h) :</p><p><a href="${link}">${link}</a></p>`,
      });
    }

    await auditLog(prisma, { actorId: user.sub, action: "client.invited", meta: { email: parsed.data.email, customerId: customer.id }, ip: clientIp(req) });
    return res.status(201).json({ ok: true, data: { id: invitation.id, expiresAt: invitation.expiresAt, emailSent, ...(emailSent ? {} : { link }) } });
  } catch (err) {
    console.error("[client/invitations]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// POST /api/client/accept-invitation — création du compte (usage unique)
// ------------------------------------------------------------
const acceptSchema = z.object({
  token: z.string().min(10),
  name: z.string().min(2).max(120),
  password: z.string().min(8).max(200),
});

clientPortalRouter.post("/accept-invitation", async (req: Request, res: Response) => {
  try {
    if (!rateLimit(`invite-accept:${clientIp(req)}`, 10, 3600_000)) return error(res, 429, "RATE_LIMITED", "Trop de tentatives — réessaie plus tard");
    const parsed = acceptSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Nom et mot de passe (8+ caractères) requis", parsed.error.flatten());

    const invitation = await prisma.clientInvitation.findUnique({ where: { token: parsed.data.token }, include: { customer: true } });
    if (!invitation || invitation.usedAt || invitation.expiresAt < new Date()) {
      return error(res, 400, "INVALID_TOKEN", "Lien invalide ou expiré");
    }
    if (invitation.customer.userId) {
      return error(res, 409, "ALREADY_LINKED", "Ce client a déjà un accès portail");
    }

    const email = invitation.email;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return error(res, 409, "EMAIL_EXISTS", "Un compte existe déjà avec cet e-mail");

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const user = await prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          email,
          name: parsed.data.name,
          passwordHash,
          role: ROLES.CLIENT,
          organizationId: invitation.customer.organizationId,
        },
      });
      await tx.customer.update({ where: { id: invitation.customerId }, data: { userId: u.id } });
      await tx.clientInvitation.update({ where: { id: invitation.id }, data: { usedAt: new Date() } });
      await tx.auditLog.create({ data: { actorId: u.id, action: "client.account.created", meta: { customerId: invitation.customerId } } });
      return u;
    });

    const token = await signSession({
      sub: user.id, email: user.email, name: user.name, role: user.role,
      organizationId: user.organizationId, customerId: invitation.customerId,
    });
    return res.status(201).json({ ok: true, data: { token, user: { id: user.id, email: user.email, name: user.name, role: user.role } } });
  } catch (err) {
    console.error("[client/accept-invitation]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// POST /api/client/login
// ------------------------------------------------------------
const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

clientPortalRouter.post("/login", async (req: Request, res: Response) => {
  try {
    if (!rateLimit(`client-login:${clientIp(req)}`, 10, 900_000)) return error(res, 429, "RATE_LIMITED", "Trop de tentatives — réessaie dans 15 minutes");
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "E-mail et mot de passe requis");

    const user = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() }, include: { clientProfile: true } });
    if (!user || !user.active || user.role !== ROLES.CLIENT) return error(res, 401, "BAD_CREDENTIALS", "Identifiants incorrects");
    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) return error(res, 401, "BAD_CREDENTIALS", "Identifiants incorrects");

    const token = await signSession({
      sub: user.id, email: user.email, name: user.name, role: user.role,
      organizationId: user.organizationId, customerId: user.clientProfile?.id,
    });
    return res.json({ ok: true, data: { token, user: { id: user.id, email: user.email, name: user.name, role: user.role } } });
  } catch (err) {
    console.error("[client/login]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// GET /api/client/projects
// ------------------------------------------------------------
clientPortalRouter.get("/projects", requireAuth, requireRole(ROLES.CLIENT), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const projects = await prisma.project.findMany({
      where: { customer: { userId: user.sub } },
      include: {
        stages: true,
        payments: true,
        documents: { where: { status: { in: ["SHARED", "APPROVED"] } }, select: { id: true, kind: true, version: true, status: true, sharedAt: true } },
        quotes: { where: { status: { in: ["SENT", "ACCEPTED"] } }, select: { id: true, version: true, status: true, total: true, validUntil: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return res.json({
      ok: true,
      data: projects.map((p) => ({
        id: p.id, reference: p.reference, type: p.type, title: p.title, status: p.status,
        currentStage: p.currentStage, deadline: p.deadline,
        stages: p.stages,
        docsToApprove: p.documents.filter((d) => d.status === "SHARED").length,
        pendingPayment: p.payments.some((x) => x.status === "PENDING") ? p.payments.filter((x) => x.status === "PENDING").reduce((s, x) => s + x.amount, 0) : null,
        quotes: p.quotes,
      })),
    });
  } catch (err) {
    console.error("[client/projects]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// GET /api/client/projects/:id — éléments partagés uniquement
// ------------------------------------------------------------
clientPortalRouter.get("/projects/:id", requireAuth, requireRole(ROLES.CLIENT), async (req: Request, res: Response) => {
  try {
    const user = getSessionUser(req);
    const { project, errorResponse } = await loadProjectFor(req.params.id, req);
    if (errorResponse) return res.status(errorResponse.status).json(errorResponse.body);
    const p = project!;
    if (user.role !== ROLES.CLIENT || p.customer.userId !== user.sub) return error(res, 404, "NOT_FOUND", "Projet introuvable");

    const documents = await prisma.projectDocument.findMany({
      where: { projectId: p.id, status: { in: ["SHARED", "APPROVED", "SUPERSEDED"] } },
      orderBy: [{ kind: "asc" }, { version: "desc" }],
      select: { id: true, kind: true, version: true, status: true, sharedAt: true, updatedAt: true },
    });
    const quotes = await prisma.projectQuote.findMany({
      where: { projectId: p.id, status: { in: ["SENT", "ACCEPTED", "REJECTED", "EXPIRED"] } },
      orderBy: { version: "desc" },
      include: { lines: { select: { label: true, qty: true, unitPrice: true, total: true } } },
    });
    const payments = await prisma.projectPayment.findMany({ where: { projectId: p.id }, orderBy: { createdAt: "asc" } });
    const comments = await prisma.projectComment.findMany({
      where: { projectId: p.id, internal: false },
      include: { author: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    });

    return res.json({
      ok: true,
      data: {
        id: p.id, reference: p.reference, type: p.type, title: p.title, status: p.status,
        currentStage: p.currentStage, deadline: p.deadline,
        stages: p.stages.map((s) => ({ code: s.code, status: s.status, startedAt: s.startedAt, completedAt: s.completedAt })),
        documents, quotes, payments, comments,
      },
    });
  } catch (err) {
    console.error("[client/project]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});

// ------------------------------------------------------------
// GET /api/client/invitation?token=… — info sur l'invitation (pré-acceptation)
// ------------------------------------------------------------
clientPortalRouter.get("/invitation", async (req: Request, res: Response) => {
  try {
    const token = String(req.query.token || "");
    if (!token) return error(res, 400, "VALIDATION", "Jeton requis");
    const invitation = await prisma.clientInvitation.findUnique({ where: { token }, include: { customer: { select: { name: true } } } });
    if (!invitation || invitation.usedAt || invitation.expiresAt < new Date()) {
      return error(res, 400, "INVALID_TOKEN", "Lien invalide ou expiré");
    }
    return res.json({ ok: true, data: { clientName: invitation.customer.name, expiresAt: invitation.expiresAt } });
  } catch (err) {
    console.error("[client/invitation]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});
