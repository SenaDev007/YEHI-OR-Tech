"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Loader2, AlertCircle, Save, Search, GraduationCap, ExternalLink,
  Building2, Users, Calendar, DollarSign, CheckCircle2, AlertTriangle,
  Clock, ArrowLeft, RefreshCw, Globe, X,
} from "lucide-react";
import { apiJson, ApiError, invalidateCache } from "@/lib/api-client";

type RemoteTenant = {
  id: string; name: string; slug: string; subdomain: string | null;
  city: string | null; primaryPhone: string | null; phone: string | null;
  primaryEmail: string | null; email: string | null; address: string | null;
  schoolType: string | null; country: string | null;
  plan?: string; planStatus?: string | null; billingCycle?: string | null;
  status?: string; students?: number; lastActivity?: string;
  expiration?: string | null; daysRemaining?: number | null;
  trialEnd?: string | null; bilingualEnabled?: boolean;
  bilingualExpiresAt?: string | null; bilingualExpired?: boolean;
  studentEnrollmentBlocked?: boolean; createdAt?: string;
};

type SaasApp = { id: string; slug: string; name: string; publicUrl: string };

const PLAN_LABELS: Record<string, string> = { SEED: "Helm Essentiel", GROW: "Helm Croissance", LEAD: "Helm Performance", NETWORK: "Helm Institution" };
const PLAN_FINANCIALS: Record<string, { initialFee: number; yearly: number; range: string }> = {
  SEED: { initialFee: 300000, yearly: 50000, range: "1-50" },
  GROW: { initialFee: 300000, yearly: 75000, range: "51-150" },
  LEAD: { initialFee: 300000, yearly: 100000, range: "151-400" },
  NETWORK: { initialFee: 300000, yearly: 150000, range: "401+" },
};
const BILINGUAL_YEARLY = 50000;

export default function TenantDashboardPage() {
  const params = useParams<{ slug: string; tenantId: string }>();
  const router = useRouter();
  const [app, setApp] = useState<SaasApp | null>(null);
  const [tenant, setTenant] = useState<RemoteTenant | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Champs éditables
  const [plan, setPlan] = useState("SEED");
  const [planStatus, setPlanStatus] = useState("ACTIVE");
  const [bilingualEnabled, setBilingualEnabled] = useState(false);
  const [expiration, setExpiration] = useState("");
  const [trialEnd, setTrialEnd] = useState("");
  const [bilingualExpiresAt, setBilingualExpiresAt] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [appsRes, tenantRes] = await Promise.all([
        apiJson<{ data: SaasApp[] }>("/api/content/saas-apps"),
        apiJson<{ data: RemoteTenant }>(`/api/academia-helm/tenants/${params.tenantId}`),
      ]);
      const foundApp = appsRes.data.find((a) => a.slug === params.slug);
      if (!foundApp) { setError("App introuvable"); return; }
      setApp(foundApp);
      setTenant(tenantRes.data);
      // Init editable fields
      setPlan(tenantRes.data.plan || "SEED");
      setPlanStatus(tenantRes.data.planStatus || "ACTIVE");
      setBilingualEnabled(tenantRes.data.bilingualEnabled || false);
      setExpiration(tenantRes.data.expiration ? tenantRes.data.expiration.slice(0, 10) : "");
      setTrialEnd(tenantRes.data.trialEnd ? tenantRes.data.trialEnd.slice(0, 10) : "");
      setBilingualExpiresAt(tenantRes.data.bilingualExpiresAt ? tenantRes.data.bilingualExpiresAt.slice(0, 10) : "");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erreur de chargement");
    } finally { setLoading(false); }
  }, [params.slug, params.tenantId]);

  useEffect(() => { load(); }, [load]);

  async function patch(body: Record<string, unknown>, label: string) {
    setSaving(true); setMsg(null);
    try {
      await apiJson(`/api/academia-helm/tenants/${params.tenantId}`, { method: "PATCH", body: JSON.stringify(body) });
      setMsg({ type: "ok", text: `✅ ${label}` });
    } catch (err) {
      setMsg({ type: "err", text: err instanceof ApiError ? err.message : "Erreur" });
    } finally { setSaving(false); }
  }

  async function patchStatus(newStatus: string, label: string) {
    setSaving(true); setMsg(null);
    try {
      await apiJson(`/api/academia-helm/tenants/${params.tenantId}`, { method: "PATCH", body: JSON.stringify({ status: newStatus }) });
      setMsg({ type: "ok", text: `✅ ${label}` });
      // Reload to get updated status
      setTimeout(() => load(), 1000);
    } catch (err) {
      setMsg({ type: "err", text: err instanceof ApiError ? err.message : "Erreur" });
    } finally { setSaving(false); }
  }

  function saveAll() {
    const body: Record<string, unknown> = {};
    if (plan !== (tenant?.plan || "SEED")) body.plan = plan;
    if (planStatus !== (tenant?.planStatus || "ACTIVE")) body.planStatus = planStatus;
    if (bilingualEnabled !== (tenant?.bilingualEnabled || false)) body.bilingualEnabled = bilingualEnabled;
    if (expiration !== (tenant?.expiration?.slice(0, 10) || "")) body.expiration = expiration ? new Date(expiration).toISOString() : null;
    if (trialEnd !== (tenant?.trialEnd?.slice(0, 10) || "")) body.trialEnd = trialEnd ? new Date(trialEnd).toISOString() : null;
    if (bilingualExpiresAt !== (tenant?.bilingualExpiresAt?.slice(0, 10) || "")) body.bilingualExpiresAt = bilingualExpiresAt ? new Date(bilingualExpiresAt).toISOString() : null;
    if (Object.keys(body).length === 0) { setMsg({ type: "err", text: "Aucun changement" }); return; }
    patch(body, "Modifications enregistrées");
  }

  if (loading) return <div className="text-center py-12 text-or font-sans text-sm animate-pulse">Chargement du tableau de bord…</div>;
  if (error || !tenant || !app) return <div className="rounded-xl border border-danger/30 bg-danger/5 p-6 text-danger"><AlertCircle className="h-5 w-5 inline mr-2" />{error || "École introuvable"}</div>;

  const email = tenant.primaryEmail || tenant.email;
  const phone = tenant.primaryPhone || tenant.phone;
  const fin = PLAN_FINANCIALS[plan] || PLAN_FINANCIALS.SEED;
  const totalYearly = fin.yearly + (bilingualEnabled ? BILINGUAL_YEARLY : 0);
  const totalFirstYear = fin.initialFee + totalYearly;
  const tenantUrl = tenant.subdomain ? `${app.publicUrl?.replace(/\/$/, "")}/${tenant.subdomain}` : `${app.publicUrl?.replace(/\/$/, "")}/${tenant.slug}`;
  const sc = tenant.status ? { ACTIVE: { label: "Actif", color: "text-success" }, TRIAL: { label: "Essai", color: "text-or" }, SUSPENDED: { label: "Suspendu", color: "text-danger" } }[tenant.status] : null;

  return (
    <div className="space-y-6">
      {/* Back + refresh */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <button onClick={() => router.push(`/manager/saas-hub/${params.slug}`)} className="inline-flex items-center gap-2 font-sans text-[10px] font-bold uppercase tracking-widest text-gris-light hover:text-or transition-colors">
          <ArrowLeft className="h-3 w-3" /> Retour à la liste
        </button>
        <button onClick={() => load()} className="btn-outline text-sm" aria-label="Rafraîchir">
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {/* Header */}
      <div>
        <span className="section-tag">Tableau de bord école</span>
        <h1 className="mt-3 font-serif text-3xl font-bold text-blanc-creme flex items-center gap-3 flex-wrap">
          {tenant.name}
          {sc && <span className={`text-sm font-sans uppercase ${sc.color}`}>{sc.label}</span>}
          {tenant.bilingualEnabled && <span className="rounded-full bg-bleu-electrique/10 border border-bleu-electrique/30 px-3 py-1 font-sans text-[10px] uppercase text-bleu-electrique">★ Bilingue</span>}
          {tenant.studentEnrollmentBlocked && <span className="rounded-full bg-danger/10 border border-danger/30 px-3 py-1 font-sans text-[10px] uppercase text-danger">⚠ Inscriptions bloquées</span>}
        </h1>
        {tenant.subdomain && (
          <a href={tenantUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 font-sans text-sm text-or hover:underline">
            <ExternalLink className="h-4 w-4" /> {tenantUrl}
          </a>
        )}
      </div>

      {/* === SECTION 1: FINANCES === */}
      <Section title="Finances" icon={<DollarSign className="h-4 w-4 text-or" />}>
        <Field label="Plan d'abonnement (éditable)">
          <select value={plan} onChange={(e) => setPlan(e.target.value)} className="manager-input w-auto" disabled={saving}>
            <option value="SEED">Helm Essentiel (1-50 élèves) — 50 000 FCFA/an</option>
            <option value="GROW">Helm Croissance (51-150) — 75 000 FCFA/an</option>
            <option value="LEAD">Helm Performance (151-400) — 100 000 FCFA/an</option>
            <option value="NETWORK">Helm Institution (401+) — 150 000 FCFA/an</option>
          </select>
        </Field>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <InfoBox label="Frais d'activation" value={`${fin.initialFee.toLocaleString("fr-FR")} FCFA`} sub="One-shot" />
          <InfoBox label="Abonnement annuel" value={`${fin.yearly.toLocaleString("fr-FR")} FCFA/an`} sub={fin.range} />
          <InfoBox label="Bilingue" value={bilingualEnabled ? `+${BILINGUAL_YEARLY.toLocaleString("fr-FR")} FCFA/an` : "Désactivé"} />
          <InfoBox label="Total 1ère année" value={`${totalFirstYear.toLocaleString("fr-FR")} FCFA`} highlight sub="Activation + annuel" />
          <InfoBox label="Total ans suivants" value={`${totalYearly.toLocaleString("fr-FR")} FCFA/an`} sub="Annuel + bilingue" />
        </div>
      </Section>

      {/* === SECTION 2: STATUT & ÉCHÉANCES === */}
      <Section title="Statut & échéances" icon={<Calendar className="h-4 w-4 text-or" />}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Statut d'abonnement (éditable)">
            <select value={planStatus} onChange={(e) => setPlanStatus(e.target.value)} className="manager-input w-auto" disabled={saving}>
              <option value="ACTIVE">ACTIVE (en règle)</option>
              <option value="TRIAL">TRIAL (essai)</option>
              <option value="SUSPENDED">SUSPENDED (suspendu)</option>
              <option value="GRACE_PERIOD">GRACE_PERIOD (période de grâce)</option>
            </select>
          </Field>
          <Field label="Échéance annuelle (éditable)">
            <input type="date" value={expiration} onChange={(e) => setExpiration(e.target.value)} className="manager-input" disabled={saving} />
          </Field>
          <Field label="Fin d'essai (vider si pas d'essai)">
            <input type="date" value={trialEnd} onChange={(e) => setTrialEnd(e.target.value)} className="manager-input" disabled={saving} />
          </Field>
          <Field label="Expiration bilingue">
            <input type="date" value={bilingualExpiresAt} onChange={(e) => setBilingualExpiresAt(e.target.value)} className="manager-input" disabled={!bilingualEnabled || saving} />
          </Field>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <InfoBox label="Jours restants" value={tenant.daysRemaining !== null && tenant.daysRemaining !== undefined ? `${tenant.daysRemaining}j` : "—"} highlight={tenant.daysRemaining !== null && tenant.daysRemaining !== undefined && tenant.daysRemaining <= 15} />
          <InfoBox label="Dernière activité" value={tenant.lastActivity ? new Date(tenant.lastActivity).toLocaleDateString("fr-FR") : "—"} />
          <InfoBox label="Créée le" value={tenant.createdAt ? new Date(tenant.createdAt).toLocaleDateString("fr-FR") : "—"} />
        </div>
      </Section>

      {/* === SECTION 3: ÉLÈVES === */}
      <Section title="Élèves" icon={<GraduationCap className="h-4 w-4 text-or" />}>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <InfoBox label="Nombre d'élèves" value={tenant.students !== undefined ? String(tenant.students) : "—"} />
          <InfoBox label="Tranche du plan" value={fin.range} />
          <InfoBox label="Inscriptions" value={tenant.studentEnrollmentBlocked ? "Bloquées" : "Autorisées"} highlight={tenant.studentEnrollmentBlocked} />
        </div>
      </Section>

      {/* === SECTION 4: CONTACT === */}
      <Section title="Contact" icon={<Users className="h-4 w-4 text-or" />}>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <InfoBox label="Ville" value={tenant.city || "—"} />
          <InfoBox label="Pays" value={tenant.country || "—"} />
          <InfoBox label="Adresse" value={tenant.address || "—"} />
          <InfoBox label="Téléphone" value={phone || "—"} />
          <InfoBox label="Email" value={email || "—"} />
          <InfoBox label="Type école" value={tenant.schoolType || "—"} />
        </div>
      </Section>

      {/* === SECTION 5: BILINGUE === */}
      <Section title="Option bilingue FR/EN" icon={<Globe className="h-4 w-4 text-or" />}>
        <label className="flex items-center gap-3 cursor-pointer">
          <input type="checkbox" checked={bilingualEnabled} onChange={(e) => setBilingualEnabled(e.target.checked)} className="h-5 w-5 accent-or" disabled={saving} />
          <div>
            <span className="text-sm text-blanc-creme font-bold">{bilingualEnabled ? "Activé" : "Désactivé"}</span>
            <span className="text-xs text-gris-light ml-2">+{BILINGUAL_YEARLY.toLocaleString("fr-FR")} FCFA/an</span>
          </div>
        </label>
      </Section>

      {/* === ACTIONS RAPIDES === */}
      <Section title="Actions rapides" icon={<AlertTriangle className="h-4 w-4 text-or" />}>
        <div className="flex flex-wrap gap-3">
          <button onClick={() => patchStatus(tenant.status === "SUSPENDED" ? "active" : "suspended", tenant.status === "SUSPENDED" ? "École réactivée" : "École suspendue")} disabled={saving} className={tenant.status === "SUSPENDED" ? "btn-primary btn-shimmer" : "btn-outline"}>
            {tenant.status === "SUSPENDED" ? "✓ Réactiver l'école" : "⏸ Suspendre l'école"}
          </button>
          <button onClick={() => { setPlanStatus("ACTIVE"); setTrialEnd(""); patch({ planStatus: "ACTIVE", trialEnd: null }, "Statut corrigé → ACTIVE"); }} disabled={saving} className="btn-outline">
            🔧 Corriger essai → Active
          </button>
          <button onClick={() => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); setExpiration(d.toISOString().slice(0, 10)); patch({ expiration: d.toISOString() }, `Échéance → ${d.toISOString().slice(0, 10)}`); }} disabled={saving} className="btn-outline">
            📅 Étendre échéance +1 an
          </button>
          {tenantUrl && <a href={tenantUrl} target="_blank" rel="noreferrer" className="btn-outline"><ExternalLink className="h-4 w-4" /> Ouvrir le portail</a>}
        </div>
      </Section>

      {/* === SAUVEGARDER === */}
      <div className="border-t border-gris-dark/30 pt-6 flex items-center justify-between gap-4">
        {msg && <div className={`rounded-lg border p-3 text-sm flex-1 ${msg.type === "ok" ? "border-success/30 bg-success/5 text-success" : "border-danger/30 bg-danger/5 text-danger"}`}>{msg.text}</div>}
        <button onClick={saveAll} disabled={saving} className="btn-primary btn-shimmer disabled:opacity-50">
          {saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Sauvegarde…</> : <><Save className="h-4 w-4" /> Sauvegarder</>}
        </button>
      </div>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-gris-dark/30 bg-noir-2 p-6">
      <div className="flex items-center gap-2 mb-4">
        {icon}
        <h2 className="font-sans text-[10px] font-bold uppercase tracking-widest text-or">{title}</h2>
      </div>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="font-sans text-[10px] font-bold uppercase tracking-widest text-gris-light">{label}</span>
      {children}
    </div>
  );
}

function InfoBox({ label, value, sub, highlight }: { label: string; value: string; sub?: string; highlight?: boolean }) {
  return (
    <div className="rounded-lg border border-gris-dark/30 bg-noir-3 p-3">
      <p className="font-sans text-[9px] font-bold uppercase tracking-wider text-gris mb-1">{label}</p>
      <p className={`text-sm font-bold ${highlight ? "text-warning" : "text-blanc-creme"}`}>{value}</p>
      {sub && <p className="text-[9px] text-gris-dark mt-0.5">{sub}</p>}
    </div>
  );
}
