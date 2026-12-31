"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Loader2, AlertCircle, ArrowRight, ShieldAlert, FileText, Receipt, ListChecks,
  FlaskConical, MessageSquare, ScrollText, Sparkles, Share2, Plus, CheckCircle2,
  XCircle, Wallet, Ban, History,
} from "lucide-react";
import { staffApi, formatXOF, formatDate, BackendApiError } from "@/lib/projects-api";
import {
  STAGES, STAGE_LABELS, STAGE_STATUS_LABELS, PROJECT_STATUS_LABELS,
  DOCUMENT_KIND_LABELS, DOC_STATUS_LABELS, PROJECT_TYPE_LABELS,
  TASK_STATUS_LABELS, AI_KIND_LABELS,
} from "@/lib/types";

type StageRow = { code: string; status: string; startedAt: string | null; completedAt: string | null; forcedReason: string | null };
type DocRow = { id: string; kind: string; version: number; status: string; source: string; updatedAt: string; sharedAt: string | null; author?: { name: string } };
type QuoteRow = { id: string; version: number; status: string; total: number; validUntil: string | null; schedule: Array<{ label: string; amount: number }> | null; lines: Array<{ id: string; label: string; qty: number; unitPrice: number; total: number }> };
type PaymentRow = { id: string; milestone: string; label: string | null; amount: number; status: string; method: string | null; paidAt: string | null };
type TaskRow = { id: string; lot: string; title: string; status: string; estimateDays: number | null };
type CaseRow = { id: string; title: string; steps: string; expected: string; result: string | null };
type IssueRow = { id: string; title: string; severity: string; status: string };
type ChecklistRow = { id: string; stage: string; label: string; done: boolean };
type CommentRow = { id: string; body: string; internal: boolean; authorRole: string; createdAt: string; author?: { name: string } };
type AuditRow = { id: string; action: string; meta: Record<string, unknown> | null; createdAt: string; ip: string | null; actor?: { name: string } | null };
type PriceItem = { id: string; code: string; label: string; unit: string; unitPrice: number; projectTypes: string[]; active: boolean };

type Project = {
  id: string; reference: string; type: string; title: string; status: string;
  currentStage: string; budget: number | null; deadline: string | null;
  decisionMaker: string | null; problem: string;
  customer: { id: string; name: string; email: string | null; phone: string | null };
  owner: { id: string; name: string } | null;
  stages: StageRow[]; documents: DocRow[]; quotes: QuoteRow[]; payments: PaymentRow[];
  tasks: TaskRow[]; testCases: CaseRow[]; issues: IssueRow[]; checklist: ChecklistRow[];
  comments: CommentRow[]; auditLogs: AuditRow[];
  workflow: { missingConditions: string[]; canAdvance: boolean };
};

const TABS = [
  { id: "summary", label: "Résumé", icon: <FileText className="h-4 w-4" /> },
  { id: "documents", label: "Documents", icon: <FileText className="h-4 w-4" /> },
  { id: "quotes", label: "Devis", icon: <Receipt className="h-4 w-4" /> },
  { id: "tasks", label: "Tâches", icon: <ListChecks className="h-4 w-4" /> },
  { id: "acceptance", label: "Recette", icon: <FlaskConical className="h-4 w-4" /> },
  { id: "messages", label: "Messages", icon: <MessageSquare className="h-4 w-4" /> },
  { id: "journal", label: "Journal", icon: <ScrollText className="h-4 w-4" /> },
] as const;

export default function ProjectDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("summary");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [priceItems, setPriceItems] = useState<PriceItem[]>([]);
  const [forceOpen, setForceOpen] = useState(false);
  const [forceForm, setForceForm] = useState({ stage: "", reason: "" });
  const [newDoc, setNewDoc] = useState({ kind: "SPEC", contentMd: "" });
  const [quoteLines, setQuoteLines] = useState<Array<{ priceItemId: string; label: string; qty: number; unitPrice: number }>>([]);
  const [commentForm, setCommentForm] = useState({ body: "", internal: false });

  const load = useCallback(async () => {
    try {
      const d = await staffApi<{ data: Project }>(`/api/projects/${id}`);
      setProject(d.data as unknown as Project);
      setError(null);
    } catch (err) {
      setError(err instanceof BackendApiError ? err.message : "Erreur inattendue");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    staffApi<{ data: PriceItem[] }>("/api/price-items").then((d) => setPriceItems((d.data as unknown as PriceItem[]).filter((x) => x.active))).catch(() => {});
  }, []);

  const run = async (key: string, fn: () => Promise<string>) => {
    setBusy(key);
    setNotice(null);
    try {
      const msg = await fn();
      if (msg) setNotice({ kind: "ok", text: msg });
      await load();
    } catch (err) {
      const msg = err instanceof BackendApiError ? `${err.message}${err.details ? ` — ${JSON.stringify(err.details)}` : ""}` : "Erreur inattendue";
      setNotice({ kind: "err", text: msg });
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <div className="flex items-center gap-2 py-12 text-or"><Loader2 className="h-5 w-5 animate-spin" /> Chargement…</div>;
  if (error || !project) return (
    <div className="flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/40 p-4 text-sm text-red-200">
      <AlertCircle className="h-4 w-4" />{error || "Projet introuvable"}
    </div>
  );

  const doAdvance = () => run("advance", async () => {
    await staffApi(`/api/projects/${id}/advance`, { method: "POST", body: JSON.stringify({}) });
    return "Étape avancée.";
  });

  const doShare = (docId: string) => run(`share-${docId}`, async () => {
    await staffApi(`/api/documents/${docId}/share`, { method: "POST", body: JSON.stringify({}) });
    return "Document partagé au client.";
  });

  const doAi = (kind: string, pmNotes?: string) => run(`ai-${kind}`, async () => {
    const d = await staffApi<{ data: { runId: string } }>(`/api/projects/${id}/ai/${kind}`, { method: "POST", body: JSON.stringify({ pmNotes }) });
    // Poll jusqu'à DONE/FAILED (max ~120 s)
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const r = await staffApi<{ data: { status: string; error: string | null } }>(`/api/ai-runs/${d.data.runId}`);
      if (r.data.status === "DONE") return "Génération IA terminée — document en brouillon.";
      if (r.data.status === "FAILED") throw new BackendApiError(r.data.error || "Génération IA échouée", 500);
    }
    return "Génération toujours en cours — consulte les runs.";
  });

  const doSendQuote = (quoteId: string) => run(`qs-${quoteId}`, async () => {
    await staffApi(`/api/quotes/${quoteId}/send`, { method: "POST", body: JSON.stringify({}) });
    return "Devis envoyé au client.";
  });

  const doManualPay = (paymentId: string) => run(`mp-${paymentId}`, async () => {
    await staffApi(`/api/payments/${paymentId}/manual`, { method: "POST", body: JSON.stringify({ method: "ESPECES", note: "Paiement manuel enregistré par l'ADMIN" }) });
    return "Paiement marqué payé.";
  });

  const doCreateQuote = () => run("quote", async () => {
    const lines = quoteLines.map((l) => ({ priceItemId: l.priceItemId || undefined, label: l.label, qty: l.qty, unitPrice: l.unitPrice }));
    await staffApi(`/api/projects/${id}/quotes`, { method: "POST", body: JSON.stringify({ lines }) });
    setQuoteLines([]);
    return "Devis créé en brouillon.";
  });

  const doCreateDoc = () => run("doc", async () => {
    await staffApi(`/api/projects/${id}/documents`, { method: "POST", body: JSON.stringify(newDoc) });
    setNewDoc({ kind: "SPEC", contentMd: "" });
    return "Document créé en brouillon.";
  });

  const doForce = () => run("force", async () => {
    await staffApi(`/api/projects/${id}/force-stage`, { method: "POST", body: JSON.stringify(forceForm) });
    setForceOpen(false);
    setForceForm({ stage: "", reason: "" });
    return "Étape forcée.";
  });

  const doToggleChecklist = (itemId: string, done: boolean) => run(`ck-${itemId}`, async () => {
    await staffApi(`/api/checklist/${itemId}`, { method: "PATCH", body: JSON.stringify({ done: !done }) });
    return "";
  });

  const doResolveIssue = (issueId: string) => run(`is-${issueId}`, async () => {
    await staffApi(`/api/issues/${issueId}`, { method: "PATCH", body: JSON.stringify({ status: "RESOLVED" }) });
    return "Anomalie résolue.";
  });

  const doComment = () => run("comment", async () => {
    await staffApi(`/api/projects/${id}/comments`, { method: "POST", body: JSON.stringify(commentForm) });
    setCommentForm({ body: "", internal: false });
    return "";
  });

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-md bg-or/15 px-2 py-1 font-mono text-xs text-or">{project.reference}</span>
          <span className="text-xs text-gris-light">{PROJECT_STATUS_LABELS[project.status] || project.status}</span>
          <span className="text-xs text-gris">{PROJECT_TYPE_LABELS[project.type as keyof typeof PROJECT_TYPE_LABELS] || project.type}</span>
        </div>
        <h1 className="mt-2 font-serif text-2xl font-bold text-blanc-creme">{project.title}</h1>
        <p className="mt-1 text-sm text-gris-light">Client : {project.customer.name} · Responsable : {project.owner?.name || "—"} · Échéance : {formatDate(project.deadline)} · Budget : {formatXOF(project.budget)}</p>
      </div>

      {notice && (
        <div className={`flex items-center gap-2 rounded-xl border p-3 text-sm ${notice.kind === "ok" ? "border-emerald-900/50 bg-emerald-950/40 text-emerald-200" : "border-red-900/50 bg-red-950/40 text-red-200"}`}>
          {notice.kind === "ok" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
          <span className="break-all">{notice.text}</span>
        </div>
      )}

      {/* Frise des étapes */}
      <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs uppercase tracking-wide text-gris-light">Processus</span>
          <div className="flex gap-2">
            <button onClick={doAdvance} disabled={busy === "advance" || !project.workflow.canAdvance}
              className="inline-flex items-center gap-1.5 rounded-lg bg-or px-3 py-1.5 text-xs font-semibold text-noir-profond disabled:cursor-not-allowed disabled:opacity-40">
              {busy === "advance" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRight className="h-3.5 w-3.5" />}
              Avancer
            </button>
            <button onClick={() => setForceOpen(!forceOpen)} className="inline-flex items-center gap-1.5 rounded-lg border border-gris-dark/40 px-3 py-1.5 text-xs text-gris-light hover:text-amber-400">
              <ShieldAlert className="h-3.5 w-3.5" /> Forcer / Revenir (ADMIN)
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STAGES.map((s) => {
            const st = project.stages.find((x) => x.code === s);
            const cls = st?.status === "DONE" ? "border-emerald-700/50 bg-emerald-950/30 text-emerald-300"
              : s === project.currentStage ? "border-or bg-or/20 text-or"
              : st?.status === "WAITING_CLIENT" ? "border-amber-700/50 bg-amber-950/30 text-amber-300"
              : "border-gris-dark/40 bg-noir-3 text-gris";
            return (
              <span key={s} className={`rounded-full border px-2.5 py-1 text-[11px] ${cls}`} title={st?.forcedReason || STAGE_STATUS_LABELS[st?.status || "LOCKED"]}>
                {STAGE_LABELS[s]}
              </span>
            );
          })}
        </div>
        {forceOpen && (
          <div className="mt-4 space-y-2 rounded-xl border border-amber-900/40 bg-amber-950/20 p-3">
            <p className="text-xs text-amber-200">Forçage réservé à l&apos;ADMIN — motif obligatoire (10+ caractères), inscrit au journal. Sert aussi de retour en arrière.</p>
            <div className="flex flex-wrap gap-2">
              <select value={forceForm.stage} onChange={(e) => setForceForm({ ...forceForm, stage: e.target.value })} className="rounded-lg border border-gris-dark/40 bg-noir-2 px-3 py-2 text-sm text-blanc-creme">
                <option value="">Étape cible…</option>
                {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
              </select>
              <input value={forceForm.reason} onChange={(e) => setForceForm({ ...forceForm, reason: e.target.value })} placeholder="Motif (10+ caractères)" className="flex-1 rounded-lg border border-gris-dark/40 bg-noir-2 px-3 py-2 text-sm text-blanc-creme" />
              <button onClick={doForce} disabled={busy === "force" || !forceForm.stage || forceForm.reason.length < 10} className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-noir-profond disabled:opacity-40">Appliquer</button>
            </div>
          </div>
        )}
      </div>

      {/* Conditions manquantes */}
      {project.workflow.missingConditions.length > 0 && project.status === "ACTIVE" && (
        <div className="rounded-xl border border-amber-900/50 bg-amber-950/30 p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-300"><Ban className="h-4 w-4" /> Conditions manquantes pour avancer</div>
          <ul className="list-disc pl-6 text-sm text-amber-200/90">
            {project.workflow.missingConditions.map((c, i) => <li key={i}>{c}</li>)}
          </ul>
        </div>
      )}

      {/* Onglets */}
      <div className="flex flex-wrap gap-1 border-b border-gris-dark/30">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm ${tab === t.id ? "border-or text-or" : "border-transparent text-gris-light hover:text-blanc-creme"}`}>
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      {/* ===== Résumé ===== */}
      {tab === "summary" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Problème / besoin">
            <p className="text-sm text-gris-light whitespace-pre-wrap">{project.problem}</p>
            <dl className="mt-4 space-y-1 text-sm">
              <InfoLine label="Décideur" value={project.decisionMaker || "—"} />
              <InfoLine label="Budget" value={formatXOF(project.budget)} />
              <InfoLine label="Délai souhaité" value={formatDate(project.deadline)} />
              <InfoLine label="Contact client" value={`${project.customer.email || "—"} · ${project.customer.phone || "—"}`} />
            </dl>
          </Panel>
          <Panel title="Génération IA">
            <p className="mb-3 text-xs text-gris-light">Rédige les documents en brouillon à partir des données du projet. Sortie toujours révisée par un humain.</p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(AI_KIND_LABELS).map(([kind, label]) => (
                <button key={kind} onClick={() => doAi(kind)} disabled={busy?.startsWith("ai-") || false}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-or/40 px-3 py-1.5 text-xs text-or hover:bg-or/10 disabled:opacity-40">
                  <Sparkles className="h-3.5 w-3.5" />{label}
                </button>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {/* ===== Documents ===== */}
      {tab === "documents" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
            <div className="mb-3 text-sm font-semibold text-blanc-creme">Nouveau document</div>
            <div className="flex flex-wrap gap-2">
              <select value={newDoc.kind} onChange={(e) => setNewDoc({ ...newDoc, kind: e.target.value })} className="rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2 text-sm text-blanc-creme">
                {Object.entries(DOCUMENT_KIND_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <input value={newDoc.contentMd} onChange={(e) => setNewDoc({ ...newDoc, contentMd: e.target.value })} placeholder="Contenu Markdown (ou via l'IA dans Résumé)" className="flex-1 rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2 text-sm text-blanc-creme" />
              <button onClick={doCreateDoc} disabled={busy === "doc" || newDoc.contentMd.length < 2} className="inline-flex items-center gap-1.5 rounded-lg bg-or px-3 py-2 text-xs font-semibold text-noir-profond disabled:opacity-40"><Plus className="h-3.5 w-3.5" />Créer</button>
            </div>
          </div>
          <div className="space-y-2">
            {project.documents.length === 0 && <EmptyLine text="Aucun document." />}
            {project.documents.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gris-dark/30 bg-noir-2 p-3">
                <div className="min-w-0">
                  <div className="text-sm text-blanc-creme">{DOCUMENT_KIND_LABELS[d.kind] || d.kind} <span className="text-gris">v{d.version}</span>
                    {d.source === "IA" && <span className="ml-2 rounded bg-violet-900/40 px-1.5 py-0.5 text-[10px] text-violet-300">IA</span>}
                  </div>
                  <div className="text-xs text-gris-light">
                    <span className={`rounded px-1.5 py-0.5 ${d.status === "APPROVED" ? "bg-emerald-900/40 text-emerald-300" : d.status === "SHARED" ? "bg-amber-900/40 text-amber-300" : "bg-gris-dark/30 text-gris-light"}`}>{DOC_STATUS_LABELS[d.status] || d.status}</span>
                    {" "}{d.sharedAt ? `· partagé le ${formatDate(d.sharedAt)}` : ""}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Link href={`/manager/projects/${id}/documents/${d.id}`} className="rounded-lg border border-gris-dark/40 px-3 py-1.5 text-xs text-gris-light hover:text-or">Éditer</Link>
                  {d.status !== "APPROVED" && d.status !== "SUPERSEDED" && (
                    <button onClick={() => doShare(d.id)} disabled={busy === `share-${d.id}`} className="inline-flex items-center gap-1 rounded-lg border border-or/40 px-3 py-1.5 text-xs text-or hover:bg-or/10 disabled:opacity-40">
                      <Share2 className="h-3 w-3" />Partager
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===== Devis ===== */}
      {tab === "quotes" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
            <div className="mb-3 text-sm font-semibold text-blanc-creme">Nouveau devis (grille tarifaire)</div>
            <div className="space-y-2">
              {quoteLines.map((l, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                  <select value={l.priceItemId} onChange={(e) => {
                    const item = priceItems.find((p) => p.id === e.target.value);
                    const copy = [...quoteLines];
                    copy[i] = { priceItemId: e.target.value, label: item?.label || l.label, qty: l.qty, unitPrice: item?.unitPrice || l.unitPrice };
                    setQuoteLines(copy);
                  }} className="min-w-[220px] flex-1 rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2 text-blanc-creme">
                    <option value="">Ligne libre…</option>
                    {priceItems.map((p) => <option key={p.id} value={p.id}>{p.label} — {formatXOF(p.unitPrice)}/{p.unit}</option>)}
                  </select>
                  <input value={l.label} onChange={(e) => { const c = [...quoteLines]; c[i].label = e.target.value; setQuoteLines(c); }} placeholder="Libellé" className="w-48 rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2 text-blanc-creme" />
                  <input type="number" min="1" value={l.qty} onChange={(e) => { const c = [...quoteLines]; c[i].qty = Number(e.target.value) || 1; setQuoteLines(c); }} className="w-16 rounded-lg border border-gris-dark/40 bg-noir-3 px-2 py-2 text-blanc-creme" />
                  <input type="number" value={l.unitPrice} onChange={(e) => { const c = [...quoteLines]; c[i].unitPrice = Number(e.target.value) || 0; setQuoteLines(c); }} className="w-28 rounded-lg border border-gris-dark/40 bg-noir-3 px-2 py-2 text-blanc-creme" />
                  <button onClick={() => setQuoteLines(quoteLines.filter((_, j) => j !== i))} className="text-gris hover:text-red-400"><XCircle className="h-4 w-4" /></button>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => setQuoteLines([...quoteLines, { priceItemId: "", label: "", qty: 1, unitPrice: 0 }])} className="inline-flex items-center gap-1 rounded-lg border border-gris-dark/40 px-3 py-1.5 text-xs text-gris-light hover:text-or"><Plus className="h-3 w-3" />Ligne</button>
                <span className="text-sm text-or">Total : {formatXOF(quoteLines.reduce((s, l) => s + Math.round(l.qty * l.unitPrice), 0))}</span>
                <button onClick={doCreateQuote} disabled={busy === "quote" || quoteLines.length === 0} className="ml-auto rounded-lg bg-or px-3 py-2 text-xs font-semibold text-noir-profond disabled:opacity-40">Créer le devis</button>
              </div>
            </div>
          </div>
          {project.quotes.length === 0 && <EmptyLine text="Aucun devis." />}
          {project.quotes.map((q) => (
            <div key={q.id} className="rounded-xl border border-gris-dark/30 bg-noir-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm text-blanc-creme">Devis v{q.version} <span className={`ml-2 rounded px-1.5 py-0.5 text-[11px] ${q.status === "ACCEPTED" ? "bg-emerald-900/40 text-emerald-300" : q.status === "SENT" ? "bg-amber-900/40 text-amber-300" : "bg-gris-dark/30 text-gris-light"}`}>{q.status}</span></div>
                <div className="flex items-center gap-3">
                  <span className="font-serif text-lg font-bold text-or">{formatXOF(q.total)}</span>
                  {q.status === "DRAFT" && <button onClick={() => doSendQuote(q.id)} disabled={busy === `qs-${q.id}`} className="rounded-lg border border-or/40 px-3 py-1.5 text-xs text-or hover:bg-or/10 disabled:opacity-40">Envoyer au client</button>}
                </div>
              </div>
              <div className="mt-2 space-y-0.5 text-xs text-gris-light">
                {q.lines.map((l) => <div key={l.id} className="flex justify-between"><span>{l.label} × {l.qty}</span><span>{formatXOF(l.total)}</span></div>)}
              </div>
              {q.schedule && (
                <div className="mt-3 border-t border-gris-dark/30 pt-2 text-xs">
                  <div className="mb-1 text-gris">Échéancier (40/30/30)</div>
                  {q.schedule.map((s, i) => <div key={i} className="flex justify-between text-gris-light"><span>{s.label}</span><span>{formatXOF(s.amount)}</span></div>)}
                </div>
              )}
            </div>
          ))}
          <div>
            <div className="mb-2 text-sm font-semibold text-blanc-creme">Paiements</div>
            {project.payments.length === 0 && <EmptyLine text="Aucun paiement — créé à l'acceptation du devis." />}
            {project.payments.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gris-dark/30 bg-noir-2 px-3 py-2 text-sm">
                <span className="text-blanc-creme">{p.label || p.milestone}</span>
                <span className="text-or">{formatXOF(p.amount)}</span>
                <span className={`rounded px-1.5 py-0.5 text-[11px] ${p.status === "PAID" ? "bg-emerald-900/40 text-emerald-300" : "bg-amber-900/40 text-amber-300"}`}>{p.status}</span>
                {p.status === "PENDING" && <button onClick={() => doManualPay(p.id)} disabled={busy === `mp-${p.id}`} className="inline-flex items-center gap-1 rounded-lg border border-gris-dark/40 px-2 py-1 text-xs text-gris-light hover:text-or"><Wallet className="h-3 w-3" />Marquer payé (manuel)</button>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===== Tâches ===== */}
      {tab === "tasks" && (
        <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
          {project.tasks.length === 0 && <EmptyLine text="Aucune tâche — génère-les avec l'IA (onglet Résumé)." />}
          <div className="space-y-1.5">
            {project.tasks.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 rounded-lg border border-gris-dark/30 bg-noir-3 px-3 py-2 text-sm">
                <span className="text-blanc-creme"><span className="mr-2 rounded bg-gris-dark/40 px-1.5 py-0.5 text-[10px] text-gris-light">{t.lot}</span>{t.title}</span>
                <span className="flex items-center gap-2 text-xs text-gris-light">
                  {t.estimateDays != null && <span>{t.estimateDays} j</span>}
                  <span className="rounded px-1.5 py-0.5 bg-gris-dark/30">{TASK_STATUS_LABELS[t.status] || t.status}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===== Recette ===== */}
      {tab === "acceptance" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Cas de test">
            {project.testCases.length === 0 && <EmptyLine text="Aucun cas de test — génère-les avec l'IA." />}
            <div className="space-y-1.5">
              {project.testCases.map((c) => (
                <div key={c.id} className="rounded-lg border border-gris-dark/30 bg-noir-3 p-2.5 text-sm">
                  <div className="text-blanc-creme">{c.title} {c.result && <span className={`ml-2 rounded px-1.5 py-0.5 text-[10px] ${c.result === "PASS" ? "bg-emerald-900/40 text-emerald-300" : "bg-red-900/40 text-red-300"}`}>{c.result}</span>}</div>
                  <div className="mt-1 text-xs text-gris">Attendu : {c.expected}</div>
                </div>
              ))}
            </div>
          </Panel>
          <Panel title="Anomalies">
            {project.issues.length === 0 && <EmptyLine text="Aucune anomalie." />}
            <div className="space-y-1.5">
              {project.issues.map((i) => (
                <div key={i.id} className="flex items-center justify-between gap-2 rounded-lg border border-gris-dark/30 bg-noir-3 px-3 py-2 text-sm">
                  <span className="text-blanc-creme">
                    <span className={`mr-2 rounded px-1.5 py-0.5 text-[10px] ${i.severity === "BLOCKING" ? "bg-red-900/50 text-red-300" : i.severity === "MAJOR" ? "bg-amber-900/40 text-amber-300" : "bg-gris-dark/30 text-gris-light"}`}>{i.severity}</span>
                    {i.title}
                  </span>
                  {i.status === "OPEN" && <button onClick={() => doResolveIssue(i.id)} disabled={busy === `is-${i.id}`} className="text-xs text-emerald-400 hover:underline">Résoudre</button>}
                </div>
              ))}
            </div>
            <div className="mt-4 border-t border-gris-dark/30 pt-3">
              <div className="mb-2 text-xs uppercase tracking-wide text-gris-light">Liste de remise</div>
              {project.checklist.length === 0 && <EmptyLine text="Aucun point de remise." />}
              <div className="space-y-1">
                {project.checklist.map((c) => (
                  <label key={c.id} className="flex cursor-pointer items-center gap-2 text-sm text-gris-light">
                    <input type="checkbox" checked={c.done} onChange={() => doToggleChecklist(c.id, c.done)} className="accent-[#C8A04B]" />
                    <span className={c.done ? "line-through text-gris" : ""}>{c.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </Panel>
        </div>
      )}

      {/* ===== Messages ===== */}
      {tab === "messages" && (
        <div className="space-y-3">
          <div className="space-y-2">
            {project.comments.length === 0 && <EmptyLine text="Aucun message." />}
            {project.comments.map((c) => (
              <div key={c.id} className={`rounded-xl border p-3 text-sm ${c.internal ? "border-violet-900/40 bg-violet-950/20" : "border-gris-dark/30 bg-noir-2"}`}>
                <div className="flex items-center justify-between text-xs text-gris-light">
                  <span>{c.author?.name || "?"} <span className="text-gris">({c.authorRole})</span>{c.internal && <span className="ml-2 rounded bg-violet-900/40 px-1.5 py-0.5 text-violet-300">Interne</span>}</span>
                  <span>{formatDate(c.createdAt)}</span>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-gris-light">{c.body}</p>
              </div>
            ))}
          </div>
          <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
            <textarea value={commentForm.body} onChange={(e) => setCommentForm({ ...commentForm, body: e.target.value })} placeholder="Ton message…" rows={3} className="w-full rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2 text-sm text-blanc-creme" />
            <div className="mt-2 flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs text-gris-light">
                <input type="checkbox" checked={commentForm.internal} onChange={(e) => setCommentForm({ ...commentForm, internal: e.target.checked })} className="accent-[#C8A04B]" />
                Note interne (invisible client)
              </label>
              <button onClick={doComment} disabled={busy === "comment" || commentForm.body.length < 1} className="rounded-lg bg-or px-3 py-1.5 text-xs font-semibold text-noir-profond disabled:opacity-40">Envoyer</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Journal ===== */}
      {tab === "journal" && (
        <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
          {project.auditLogs.length === 0 && <EmptyLine text="Journal vide." />}
          <div className="space-y-1.5">
            {project.auditLogs.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center gap-2 border-b border-gris-dark/20 pb-1.5 text-xs text-gris-light last:border-0">
                <History className="h-3 w-3 text-or" />
                <span className="w-40 shrink-0 text-gris">{new Date(l.createdAt).toLocaleString("fr-FR")}</span>
                <span className="rounded bg-gris-dark/30 px-1.5 py-0.5 font-mono text-[10px] text-or">{l.action}</span>
                <span className="text-gris-light">{l.actor?.name || "système"}</span>
                {l.meta && <span className="truncate text-gris">{JSON.stringify(l.meta)}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
      <div className="mb-3 text-sm font-semibold text-blanc-creme">{title}</div>
      {children}
    </div>
  );
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-gris">{label}</dt>
      <dd className="text-right text-gris-light">{value}</dd>
    </div>
  );
}

function EmptyLine({ text }: { text: string }) {
  return <div className="rounded-lg border border-dashed border-gris-dark/30 p-4 text-center text-xs text-gris">{text}</div>;
}
