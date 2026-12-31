import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { error } from "../lib/rbac";
import { clientIp, rateLimit } from "../lib/rate-limit";
import { enqueueEvent, auditLog } from "../lib/audit";
import { PROJECT_TYPES } from "../lib/workflow";

export const publicRouter = Router();

/**
 * POST /api/public/requests — demande de projet publique (spec §6).
 * `website` est un piège antispam qui doit rester vide.
 * Limite : 5 par heure et par IP. Consentement horodaté.
 */
const requestSchema = z.object({
  name: z.string().min(2).max(120),
  company: z.string().max(120).optional(),
  email: z.string().email(),
  phone: z.string().max(40).optional(),
  type: z.enum(PROJECT_TYPES),
  problem: z.string().min(10).max(5000),
  budget: z.number().int().positive().optional(),
  deadline: z.string().max(40).optional(),
  consent: z.boolean().refine((v) => v === true, "Consentement requis"),
  website: z.string().max(200).optional(), // honeypot — validé après parsing
});

publicRouter.post("/requests", async (req: Request, res: Response) => {
  try {
    const ip = clientIp(req);
    if (!rateLimit(`public-req:${ip}`, 5, 3600_000)) {
      return error(res, 429, "RATE_LIMITED", "Trop de demandes depuis cette adresse. Réessaie dans une heure.");
    }
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) return error(res, 400, "VALIDATION", "Formulaire incomplet", parsed.error.flatten());
    if (parsed.data.website && parsed.data.website.length > 0) {
      // honeypot rempli → réponse neutre, rien n'est enregistré
      return res.json({ ok: true });
    }

    const org = await prisma.organization.findFirst();
    if (!org) return error(res, 503, "NO_ORG", "Organisation non configurée");

    const { name, company, email, phone, type, problem, budget, deadline, consent } = parsed.data;
    const emailLower = email.toLowerCase();

    const result = await prisma.$transaction(async (tx) => {
      let customer = await tx.customer.findFirst({ where: { email: emailLower, organizationId: org.id } });
      if (!customer) {
        customer = await tx.customer.create({
          data: { name, email: emailLower, phone, type: "PARTICULIER", organizationId: org.id },
        });
      }
      const year = new Date().getFullYear();
      const count = await tx.customerOrder.count();
      const leadNumber = `LEAD-${year}-${String(count + 1).padStart(4, "0")}`;
      const order = await tx.customerOrder.create({
        data: {
          number: leadNumber,
          title: `Demande ${type} — ${name}`,
          description: problem,
          price: budget ?? 0,
          status: "NOUVELLE",
          profitCenter: "DEV",
          organizationId: org.id,
          customerId: customer.id,
        } as Prisma.CustomerOrderUncheckedCreateInput,
      });
      await auditLog(tx, {
        action: "request.created",
        meta: { email: emailLower, type, consent, ip, deadline: deadline ?? null, orderId: order.id },
        ip,
      });
      await enqueueEvent(tx, "request.created", {
        name, company: company ?? null, email: emailLower, phone: phone ?? null,
        type, problem, budget: budget ?? null, deadline: deadline ?? null,
        orderId: order.id, ip,
      });
      return { order };
    });

    return res.status(201).json({ ok: true, data: { id: result.order.id, number: result.order.number } });
  } catch (err) {
    console.error("[public/requests]", err);
    return error(res, 500, "INTERNAL", "Erreur serveur");
  }
});
