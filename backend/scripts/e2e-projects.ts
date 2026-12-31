/**
 * E2E — parcours complet de la demande à MAINTENANCE (spec §14.8)
 * avec IA et FedaPay SIMULÉS (créations directes via API).
 *
 * Usage :
 *   DATABASE_URL="postgresql://…yehiortech…" JWT_SECRET="e2e-secret-64-caractères-minimum-xxxxxxxxxxxx" \
 *   JWT_SECRET_E2E_OK=1 npx tsx scripts/e2e-projects.ts
 *
 * Le script démarre le backend sur :3101, exécute le scénario, puis
 * SUPPRIME toutes les données de test (aucun faux client laissé en base).
 */
import { spawn } from "child_process";

const BASE = "http://localhost:3101";
const JWT_SECRET = process.env.JWT_SECRET || "e2e-secret-64-caractères-minimum-xxxxxxxxxxxx";
const results: Array<{ name: string; ok: boolean; detail?: string }> = [];

function check(name: string, ok: boolean, detail?: string) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "✅" : "❌"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

async function api(path: string, options: RequestInit & { token?: string } = {}) {
  const { token, ...rest } = options;
  const res = await fetch(`${BASE}${path}`, {
    ...rest,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(rest.headers || {}) },
  });
  let body: Record<string, unknown> = {};
  try { body = await res.json(); } catch {}
  return { status: res.status, body };
}

function signToken(payload: Record<string, unknown>): Promise<string> {
  // jose est disponible dans backend/node_modules
  return import("jose").then(async ({ SignJWT }) => {
    return new SignJWT(payload)
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(JWT_SECRET));
  });
}

async function waitServer(): Promise<void> {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Serveur E2E non démarré");
}

async function main() {
  const child = spawn("npx", ["tsx", "src/index.ts"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: "3101",
      DATABASE_URL: process.env.DATABASE_URL!,
      JWT_SECRET,
      FEDAPAY_WEBHOOK_SECRET: "e2e-webhook-secret",
      N8N_WEBHOOK_SECRET: "e2e-n8n-secret",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (d) => process.stdout.write(`[srv] ${d}`));
  child.stderr.on("data", (d) => process.stdout.write(`[srv-err] ${d}`));

  try {
    await waitServer();
    const { PrismaClient } = await import("@prisma/client");
    const pdb = new PrismaClient();
    // Utilisateur ADMIN réel (FK ownerId sur les projets)
    const pdb0 = pdb;
    const adminUser = await pdb0.user.upsert({
      where: { email: "e2e-admin@test.yehiortech.com" },
      update: {},
      create: {
        email: "e2e-admin@test.yehiortech.com",
        name: "E2E Admin",
        passwordHash: "$2a$10$e2e/e2e/e2e",
        role: "ADMIN",
        organizationId: await orgId(),
      },
    });
    await pdb0.$disconnect();
    const adminToken = await signToken({ sub: adminUser.id, email: adminUser.email, name: adminUser.name, role: "ADMIN", organizationId: (await orgId()) });

    // ---------- 1. Demande publique ----------
    const req = await api("/api/public/requests", {
      method: "POST",
      body: JSON.stringify({
        name: "Client Test E2E", email: "e2e-client@test.yehiortech.com", phone: "+22900000000",
        type: "VITRINE", problem: "Besoin d'un site vitrine pour présenter nos services de conseil.",
        budget: 450000, deadline: "avant juin 2027", consent: true, website: "",
      }),
    });
    check("demande publique créée", req.status === 201, String((req.body as { data?: { number?: string } }).data?.number));

    // Honeypot rempli → réponse neutre
    const honeypot = await api("/api/public/requests", {
      method: "POST",
      body: JSON.stringify({ name: "Bot", email: "bot@spam.com", type: "VITRINE", problem: "xxxxxxxxxxxxx", consent: true, website: "http://spam" }),
    });
    check("piège antispam neutre", honeypot.status === 200);

    // ---------- 2. Création du projet ----------
    const org = await orgId();
    const cust = await pdb.customer.findFirst({ where: { email: "e2e-client@test.yehiortech.com" } });
    const custId = cust?.id || "";
    check("client récupéré depuis la demande publique", Boolean(custId));

    const proj = await api("/api/projects", {
      method: "POST", token: adminToken,
      body: JSON.stringify({ type: "VITRINE", title: "E2E — Site vitrine test", customerId: custId, problem: "Vitrine de présentation avec formulaire de contact.", decisionMaker: "Directrice (rôle E2E)", budget: 450000, deadline: new Date(Date.now() + 90 * 864e5).toISOString() }),
    });
    const projectId = (proj.body as { data?: { id?: string } }).data?.id || "";
    check("projet créé", proj.status === 201 && Boolean(projectId), `référence ${(proj.body as { data?: { reference?: string } }).data?.reference}`);

    // ---------- 3. Conditions QUALIFICATION : décision accepté ----------
    const early = await api(`/api/projects/${projectId}/advance`, { method: "POST", token: adminToken });
    check("avance refusée sans conditions (409)", early.status === 409, JSON.stringify((early.body as { details?: string[] }).details || []));
    const qualif = await api(`/api/projects/${projectId}/qualification`, { method: "POST", token: adminToken, body: JSON.stringify({ decision: "accepte" }) });
    check("décision de qualification acceptée", qualif.status === 200);

    // ---------- 4. Compte client + DISCOVERY ----------
    const invite = await api("/api/client/invitations", { method: "POST", token: adminToken, body: JSON.stringify({ email: "e2e-client@test.yehiortech.com", customerId: custId }) });
    const inviteToken = (invite.body as { data?: { link?: string } }).data?.link?.split("token=")[1] || "";
    check("invitation créée (72 h)", Boolean(inviteToken));
    const clientAuth = await api("/api/client/accept-invitation", { method: "POST", body: JSON.stringify({ token: inviteToken, name: "Client Test", password: "motdepasse-e2e" }) });
    const clientToken = (clientAuth.body as { data?: { token?: string } }).data?.token || "";
    check("compte client créé via invitation", Boolean(clientToken));

    const adv1 = await api(`/api/projects/${projectId}/advance`, { method: "POST", token: adminToken });
    check("QUALIFICATION → DISCOVERY", adv1.status === 200, JSON.stringify((adv1.body as { data?: unknown }).data || (adv1.body as { details?: unknown }).details));

    const dr = await api(`/api/projects/${projectId}/documents`, { method: "POST", token: adminToken, body: JSON.stringify({ kind: "DISCOVERY_REPORT", contentMd: "# Compte rendu\nRésumé du besoin client." }) });
    const drId = (dr.body as { data?: { id?: string } }).data?.id || "";
    await api(`/api/documents/${drId}/share`, { method: "POST", token: adminToken });
    const dec = await api(`/api/documents/${drId}/decision`, { method: "POST", token: clientToken, body: JSON.stringify({ decision: "APPROVE", comment: "OK" }) });
    check("compte rendu approuvé par le client", dec.status === 200);

    // ---------- 5. Document approuvé immuable (§14.3) ----------
    const patchApproved = await api(`/api/documents/${drId}`, { method: "PATCH", token: adminToken, body: JSON.stringify({ contentMd: "tentative" }) });
    check("document APPROVED immuable (409)", patchApproved.status === 409);

    const adv2 = await api(`/api/projects/${projectId}/advance`, { method: "POST", token: adminToken });
    check("DISCOVERY → SPEC", adv2.status === 200);

    const spec = await api(`/api/projects/${projectId}/documents`, { method: "POST", token: adminToken, body: JSON.stringify({ kind: "SPEC", contentMd: "# Cahier des charges\nFonctionnalités de la vitrine." }) });
    const specId = (spec.body as { data?: { id?: string } }).data?.id || "";
    await api(`/api/documents/${specId}/share`, { method: "POST", token: adminToken });
    await api(`/api/documents/${specId}/decision`, { method: "POST", token: clientToken, body: JSON.stringify({ decision: "APPROVE" }) });
    const adv3 = await api(`/api/projects/${projectId}/advance`, { method: "POST", token: adminToken });
    check("SPEC → DESIGN", adv3.status === 200);

    // ---------- 6. DESIGN : docs approuvés par PM + client ----------
    for (const kind of ["SITEMAP", "CONTENT_PLAN"]) {
      const d = await api(`/api/projects/${projectId}/documents`, { method: "POST", token: adminToken, body: JSON.stringify({ kind, contentMd: `# ${kind}\nContenu de conception.` }) });
      const id = (d.body as { data?: { id?: string } }).data?.id || "";
      if (kind === "CONTENT_PLAN") {
        // PM partage d'abord, le client approuve (maquettes liées), puis le PM valide
        await api(`/api/documents/${id}/share`, { method: "POST", token: adminToken });
        await api(`/api/documents/${id}/decision`, { method: "POST", token: clientToken, body: JSON.stringify({ decision: "APPROVE" }) });
        await api(`/api/documents/${id}/decision`, { method: "POST", token: adminToken, body: JSON.stringify({ decision: "APPROVE" }) });
      } else {
        await api(`/api/documents/${id}/decision`, { method: "POST", token: adminToken, body: JSON.stringify({ decision: "APPROVE" }) });
      }
    }
    const adv4 = await api(`/api/projects/${projectId}/advance`, { method: "POST", token: adminToken });
    check("DESIGN → QUOTE", adv4.status === 200);

    // ---------- 7. Devis, contrat, échéancier ----------
    const quote = await api(`/api/projects/${projectId}/quotes`, {
      method: "POST", token: adminToken,
      body: JSON.stringify({ lines: [{ priceItemId: undefined, label: "Site vitrine", qty: 1, unitPrice: 450000 }] }),
    });
    const quoteId = (quote.body as { data?: { id?: string } }).data?.id || "";
    const total = (quote.body as { data?: { total?: number } }).data?.total;
    const schedule = (quote.body as { data?: { schedule?: Array<{ amount: number }> } }).data?.schedule;
    check("devis créé — total serveur", total === 450000, `total=${total}`);
    check("échéancier 40/30/30 sommant juste", (schedule || []).reduce((s, x) => s + x.amount, 0) === 450000 && schedule?.length === 3, JSON.stringify(schedule?.map((s) => s.amount)));
    await api(`/api/quotes/${quoteId}/send`, { method: "POST", token: adminToken });
    const qdec = await api(`/api/quotes/${quoteId}/decision`, { method: "POST", token: clientToken, body: JSON.stringify({ decision: "ACCEPTED" }) });
    check("devis accepté par le client (contrat généré)", qdec.status === 200);

    // Paiement manuel du premier jalon
    const payList = (await api(`/api/projects/${projectId}`, { token: adminToken })).body as { data?: { payments?: Array<{ id: string; milestone: string; status: string }> } };
    const startPayment = payList.data?.payments?.find((p) => p.milestone === "START");
    const mpay = await api(`/api/payments/${startPayment?.id}/manual`, { method: "POST", token: adminToken, body: JSON.stringify({ method: "VIREMENT", note: "Virement reçu — justificatif E2E" }) });
    check("premier paiement manuel PAID", mpay.status === 200);
    const adv5 = await api(`/api/projects/${projectId}/advance`, { method: "POST", token: adminToken });
    check("QUOTE → DEVELOPMENT", adv5.status === 200);

    // ---------- 8. Tâches (IA simulée via API), DEVELOPMENT ----------
    const task = await api(`/api/projects/${projectId}/tasks`, { method: "POST", token: adminToken, body: JSON.stringify({ lot: "DEV", title: "Intégrer les pages", status: "TODO" }) });
    const taskId = (task.body as { data?: { id?: string } }).data?.id || "";
    const early2 = await api(`/api/projects/${projectId}/advance`, { method: "POST", token: adminToken });
    check("avance refusée tant que tâches non DONE (409)", early2.status === 409);
    await api(`/api/tasks/${taskId}`, { method: "PATCH", token: adminToken, body: JSON.stringify({ status: "DONE" }) });
    const adv6 = await api(`/api/projects/${projectId}/advance`, { method: "POST", token: adminToken });
    check("DEVELOPMENT → ACCEPTANCE", adv6.status === 200);

    // ---------- 9. Recette : anomalie bloquante puis PV ----------
    const issue = await api(`/api/projects/${projectId}/issues`, { method: "POST", token: adminToken, body: JSON.stringify({ title: "Formulaire cassé", severity: "BLOCKING" }) });
    const issueId = (issue.body as { data?: { id?: string } }).data?.id || "";
    const early3 = await api(`/api/projects/${projectId}/advance`, { method: "POST", token: adminToken });
    check("avance refusée avec anomalie BLOCKING (409)", early3.status === 409);
    await api(`/api/issues/${issueId}`, { method: "PATCH", token: adminToken, body: JSON.stringify({ status: "RESOLVED" }) });
    const pv = await api(`/api/projects/${projectId}/documents`, { method: "POST", token: adminToken, body: JSON.stringify({ kind: "ACCEPTANCE_REPORT", contentMd: "# PV de recette\nSans réserve." }) });
    const pvId = (pv.body as { data?: { id?: string } }).data?.id || "";
    await api(`/api/documents/${pvId}/share`, { method: "POST", token: adminToken });
    await api(`/api/documents/${pvId}/decision`, { method: "POST", token: clientToken, body: JSON.stringify({ decision: "APPROVE" }) });
    const adv7 = await api(`/api/projects/${projectId}/advance`, { method: "POST", token: adminToken });
    check("ACCEPTANCE → DELIVERY", adv7.status === 200);

    // ---------- 10. Livraison : checklist + solde ----------
    const ck = await api(`/api/projects/${projectId}/checklist`, { method: "POST", token: adminToken, body: JSON.stringify({ stage: "DELIVERY", label: "Code source remis" }) });
    const ckId = (ck.body as { data?: { id?: string } }).data?.id || "";
    await api(`/api/checklist/${ckId}`, { method: "PATCH", token: adminToken, body: JSON.stringify({ done: true }) });
    const mid = payList.data?.payments?.find((p) => p.milestone === "MID");
    const fin = payList.data?.payments?.find((p) => p.milestone === "FINAL");
    if (mid) await api(`/api/payments/${mid.id}/manual`, { method: "POST", token: adminToken, body: JSON.stringify({ method: "ESPECES", note: "Espèces E2E" }) });
    if (fin) await api(`/api/payments/${fin.id}/manual`, { method: "POST", token: adminToken, body: JSON.stringify({ method: "ESPECES", note: "Solde E2E" }) });
    const adv8 = await api(`/api/projects/${projectId}/advance`, { method: "POST", token: adminToken });
    check("DELIVERY → MAINTENANCE", adv8.status === 200);

    // ---------- 11. Forçage + retour arrière (ADMIN) ----------
    const force = await api(`/api/projects/${projectId}/force-stage`, { method: "POST", token: adminToken, body: JSON.stringify({ stage: "DEVELOPMENT", reason: "Retour E2E pour test de régression" }) });
    check("retour arrière ADMIN", force.status === 200);
    const forceShort = await api(`/api/projects/${projectId}/force-stage`, { method: "POST", token: adminToken, body: JSON.stringify({ stage: "DELIVERY", reason: "court" }) });
    check("motif < 10 caractères refusé (400)", forceShort.status === 400);
    await api(`/api/projects/${projectId}/force-stage`, { method: "POST", token: adminToken, body: JSON.stringify({ stage: "MAINTENANCE", reason: "Retour E2E pour finaliser le scénario" }) });

    // ---------- 12. Isolation client (§14.2) ----------
    const otherCustomer = await pdb.customer.create({ data: { name: "Autre client E2E", email: "e2e-autre@test.yehiortech.com", organizationId: org } });
    const other = await api("/api/projects", { method: "POST", token: adminToken, body: JSON.stringify({ type: "SAAS", title: "E2E — Autre client", customerId: otherCustomer.id, problem: "Projet d'un autre client pour l'isolation.", decisionMaker: "Directeur (rôle E2E)", budget: 500000, deadline: new Date(Date.now() + 60 * 864e5).toISOString() }) });
    const otherId = (other.body as { data?: { id?: string } }).data?.id || "";
    const cross = await api(`/api/client/projects/${otherId}`, { token: clientToken });
    check("client ne voit pas le projet d'un autre (404)", cross.status === 404);
    // le client ne peut pas avancer un projet
    const clientAdvance = await api(`/api/projects/${otherId}/advance`, { method: "POST", token: clientToken });
    check("client ne peut pas avancer (403/404)", clientAdvance.status === 403 || clientAdvance.status === 404);

    // ---------- 13. Deux advance simultanés (§14.6) ----------
    // Prêt uniquement pour QUALIFICATION→DISCOVERY (aucun compte rendu approuvé)
    await api(`/api/projects/${otherId}/qualification`, { method: "POST", token: adminToken, body: JSON.stringify({ decision: "accepte" }) });
    const [r1, r2] = await Promise.all([
      api(`/api/projects/${otherId}/advance`, { method: "POST", token: adminToken }),
      api(`/api/projects/${otherId}/advance`, { method: "POST", token: adminToken }),
    ]);
    const advanced = [r1, r2].filter((r) => r.status === 200).length;
    check("deux advance simultanés → une seule avancée", advanced === 1, `statuses=${r1.status},${r2.status}`);

    // ---------- 14. Webhook FedaPay (§14.4) ----------
    const evtBody = JSON.stringify({ event: "transaction.completed", data: { id: 999888777, status: "completed", amount: 450000 } });
    const badSig = await api("/api/webhooks/fedapay", { method: "POST", body: evtBody, headers: { "x-fedapay-signature": "t=1,s=deadbeef" } });
    check("signature webhook fausse refusée (401)", badSig.status === 401);
    const { createHmac } = await import("crypto");
    const ts = Date.now();
    const sig = createHmac("sha256", "e2e-webhook-secret").update(`${ts}.${evtBody}`).digest("hex");
    const wh1 = await api("/api/webhooks/fedapay", { method: "POST", body: evtBody, headers: { "x-fedapay-signature": `t=${ts},s=${sig}` } });
    const wh2 = await api("/api/webhooks/fedapay", { method: "POST", body: evtBody, headers: { "x-fedapay-signature": `t=${ts},s=${sig}` } });
    check("webhook valide accepté", wh1.status === 200, JSON.stringify(wh1.body));
    check("webhook en double ignoré", (wh2.body as { duplicate?: boolean }).duplicate === true);

    // ---------- 15. Clôture ----------
    const close = await api(`/api/projects/${projectId}`, { method: "PATCH", token: adminToken, body: JSON.stringify({ status: "COMPLETED" }) });
    check("clôture maintenance → COMPLETED (ADMIN)", close.status === 200);

    // ---------- Nettoyage ----------
    await prismaCleanup(projectId, otherId);
    console.log("\n🧹 Données de test supprimées.");
  } finally {
    child.kill("SIGTERM");
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n===== E2E : ${results.length - failed.length}/${results.length} OK =====`);
  if (failed.length > 0) process.exit(1);
}

let cachedOrg: string | null = null;
async function orgId(): Promise<string> {
  if (cachedOrg) return cachedOrg;
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  const org = await prisma.organization.findFirstOrThrow();
  cachedOrg = org.id;
  await prisma.$disconnect();
  return cachedOrg;
}

/** Nettoyage : supprime projets + client de test (cascade). */
async function prismaCleanup(...projectIds: string[]) {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  try {
    await prisma.project.deleteMany({ where: { OR: [{ customer: { email: { in: ["e2e-client@test.yehiortech.com", "e2e-autre@test.yehiortech.com"] } } }, { title: { startsWith: "E2E —" } }] } });
    await prisma.user.deleteMany({ where: { email: { in: ["e2e-client@test.yehiortech.com", "e2e-admin@test.yehiortech.com"] } } });
    await prisma.clientInvitation.deleteMany({ where: { email: "e2e-client@test.yehiortech.com" } });
    await prisma.customer.deleteMany({ where: { email: { in: ["e2e-client@test.yehiortech.com", "e2e-autre@test.yehiortech.com"] } } });
    await prisma.customerOrder.deleteMany({ where: { customer: { email: "e2e-client@test.yehiortech.com" } } });
    await prisma.auditLog.deleteMany({ where: { meta: { path: ["email"], equals: "e2e-client@test.yehiortech.com" } as never } });
    await prisma.webhookEvent.deleteMany({ where: { eventId: "999888777" } });
    await prisma.outboxEvent.deleteMany({ where: { payload: { path: ["email"], equals: "e2e-client@test.yehiortech.com" } as never } });
    await prisma.auditLog.deleteMany({ where: { projectId: { in: projectIds.filter(Boolean) } } });
    // projects cascaded via customer delete
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => { console.error("E2E FATAL:", e); process.exit(1); });
