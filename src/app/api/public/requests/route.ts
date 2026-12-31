import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { PROJECT_TYPES } from "@/lib/types";

/**
 * POST /api/public/requests — « Démarrer un projet » (spec §6).
 * Même contrat que le backend Railway ; route same-origin utilisée par le
 * formulaire public. Piège antispam `website` (doit rester vide), limite
 * 5/heure/IP, consentement horodaté.
 */
const buckets = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const arr = (buckets.get(ip) || []).filter((t) => now - t < 3600_000);
  if (arr.length >= 5) { buckets.set(ip, arr); return true; }
  arr.push(now);
  buckets.set(ip, arr);
  return false;
}

export async function POST(request: Request) {
  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (rateLimited(ip)) {
      return NextResponse.json({ ok: false, code: "RATE_LIMITED", message: "Trop de demandes depuis cette adresse. Réessaie dans une heure." }, { status: 429 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const name = String(body.name || "").trim();
    const company = String(body.company || "").trim() || undefined;
    const email = String(body.email || "").trim().toLowerCase();
    const phone = String(body.phone || "").trim() || undefined;
    const type = String(body.type || "");
    const problem = String(body.problem || "").trim();
    const budget = Number(body.budget) > 0 ? Math.round(Number(body.budget)) : undefined;
    const deadline = String(body.deadline || "").trim() || undefined;
    const consent = body.consent === true;
    const website = String(body.website || "");

    // Piège antispam : réponse neutre, rien n'est enregistré
    if (website.length > 0) return NextResponse.json({ ok: true });

    if (name.length < 2 || !email.includes("@") || problem.length < 10 || !(PROJECT_TYPES as readonly string[]).includes(type) || !consent) {
      return NextResponse.json({ ok: false, code: "VALIDATION", message: "Formulaire incomplet ou consentement manquant." }, { status: 400 });
    }

    const org = await prisma.organization.findFirst();
    if (!org) return NextResponse.json({ ok: false, code: "NO_ORG", message: "Organisation non configurée." }, { status: 503 });

    const customer = await prisma.customer.upsert({
      where: { id: `lead-${email.replace(/[^a-z0-9]/g, "-")}` },
      update: { name, phone, ...(company ? {} : {}) },
      create: {
        id: `lead-${email.replace(/[^a-z0-9]/g, "-")}`,
        name,
        email,
        phone,
        type: "PARTICULIER",
        organizationId: org.id,
      },
    }).catch(async () => {
      // upsert par id peut entrer en conflit — fallback par email
      const found = await prisma.customer.findFirst({ where: { email, organizationId: org.id } });
      if (found) return found;
      return prisma.customer.create({ data: { name, email, phone, type: "PARTICULIER", organizationId: org.id } });
    });

    const year = new Date().getFullYear();
    const count = await prisma.customerOrder.count();
    const leadNumber = `LEAD-${year}-${String(count + 1).padStart(4, "0")}`;

    const order = await prisma.customerOrder.create({
      data: {
        number: leadNumber,
        title: `Demande ${type} — ${name}`,
        description: problem + (budget ? `\nBudget : ${budget} FCFA` : "") + (company ? `\nEntreprise : ${company}` : "") + (phone ? `\nTéléphone : ${phone}` : "") + (deadline ? `\nDélai souhaité : ${deadline}` : ""),
        price: budget ?? 0,
        status: "NOUVELLE",
        profitCenter: "DEV",
        organizationId: org.id,
        customerId: customer.id,
      },
    });

    await prisma.$transaction([
      prisma.auditEvent.create({
        data: {
          action: "request.created",
          entity: "CustomerOrder",
          entityId: order.id,
          details: `Demande projet ${type} — ${leadNumber} — consentement ${consent ? "oui" : "non"} — IP ${ip}`,
        },
      }),
      prisma.outboxEvent.create({
        data: {
          type: "request.created",
          payload: {
            name, company: company ?? null, email, phone: phone ?? null,
            type, problem, budget: budget ?? null, deadline: deadline ?? null,
            orderId: order.id, ip,
          } as never,
        },
      }),
    ]);

    return NextResponse.json({ ok: true, data: { id: order.id, number: order.number } }, { status: 201 });
  } catch (err) {
    console.error("[public/requests]", err);
    return NextResponse.json({ ok: false, code: "INTERNAL", message: "Erreur serveur" }, { status: 500 });
  }
}
