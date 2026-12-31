"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  Loader2, AlertCircle, CheckCircle2, XCircle, FileText, Receipt, Wallet,
  MessageSquare, ExternalLink, Send,
} from "lucide-react";
import { clientApi, formatXOF, formatDate, BackendApiError } from "@/lib/projects-api";
import { STAGES, STAGE_LABELS, DOCUMENT_KIND_LABELS, DOC_STATUS_LABELS } from "@/lib/types";

type Doc = { id: string; kind: string; version: number; status: string; sharedAt: string | null };
type Quote = { id: string; version: number; status: string; total: number; validUntil: string | null; lines: Array<{ label: string; qty: number; unitPrice: number; total: number }> };
type Payment = { id: string; milestone: string; label: string | null; amount: number; status: string; method: string | null; paidAt: string | null };
type Comment = { id: string; body: string; createdAt: string; author?: { name: string } };
type Stage = { code: string; status: string };
type Project = {
  id: string; reference: string; type: string; title: string; status: string;
  currentStage: string; deadline: string | null;
  stages: Stage[]; documents: Doc[]; quotes: Quote[]; payments: Payment[]; comments: Comment[];
};

export default function ClientProjectPage() {
  const params = useParams<{ id: string }>();
  const search = useSearchParams();
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [comment, setComment] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await clientApi<{ data: Project }>(`/api/client/projects/${params.id}`);
      setProject(d.data as unknown as Project);
      setError(null);
    } catch (err) {
      setError(err instanceof BackendApiError ? err.message : "Erreur inattendue");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => { void load(); }, [load]);

  const run = async (key: string, fn: () => Promise<string>) => {
    setBusy(key); setNotice(null);
    try { const m = await fn(); if (m) setNotice({ kind: "ok", text: m }); await load(); }
    catch (err) { setNotice({ kind: "err", text: err instanceof BackendApiError ? err.message : "Erreur inattendue" }); }
    finally { setBusy(null); }
  };

  const doDecision = (docId: string, decision: "APPROVE" | "REJECT") => run(`d-${docId}`, async () => {
    await clientApi(`/api/documents/${docId}/decision`, { method: "POST", body: JSON.stringify({ decision, comment: "" }) });
    return decision === "APPROVE" ? "Document approuvé. Merci !" : "Refus enregistré — l'équipe revient vers toi.";
  });

  const doQuoteDecision = (quoteId: string, decision: "ACCEPTED" | "REJECTED") => run(`q-${quoteId}`, async () => {
    await clientApi(`/api/quotes/${quoteId}/decision`, { method: "POST", body: JSON.stringify({ decision }) });
    return decision === "ACCEPTED" ? "Devis accepté ! Les échéances de paiement sont créées." : "Devis refusé.";
  });

  const doCheckout = (paymentId: string) => run(`p-${paymentId}`, async () => {
    const d = await clientApi<{ data: { url: string } }>(`/api/payments/${paymentId}/checkout`, { method: "POST", body: JSON.stringify({}) });
    window.location.href = d.data.url;
    return "";
  });

  const doComment = () => run("c", async () => {
    await clientApi(`/api/projects/${params.id}/comments`, { method: "POST", body: JSON.stringify({ body: comment }) });
    setComment("");
    return "";
  });

  if (loading) return <div className="flex min-h-screen items-center justify-center gap-2 bg-noir-profond text-or"><Loader2 className="h-5 w-5 animate-spin" /> Chargement…</div>;
  if (error || !project) return (
    <div className="flex min-h-screen items-center justify-center bg-noir-profond px-4">
      <div className="flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/40 p-4 text-sm text-red-200"><AlertCircle className="h-4 w-4" />{error || "Projet introuvable"} <Link href="/client" className="ml-2 text-or hover:underline">← Mes projets</Link></div>
    </div>
  );

  const docsToApprove = project.documents.filter((d) => d.status === "SHARED");
  const paymentFlag = search.get("payment");

  return (
    <div className="min-h-screen bg-noir-profond px-4 py-10">
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <Link href="/client" className="text-xs text-gris hover:text-or">← Mes projets</Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-or/15 px-2 py-1 font-mono text-xs text-or">{project.reference}</span>
            {paymentFlag && <span className="rounded-md bg-emerald-900/40 px-2 py-1 text-xs text-emerald-300">Retour de paiement enregistré — la confirmation arrive par l&apos;API.</span>}
          </div>
          <h1 className="mt-2 font-serif text-2xl font-bold text-blanc-creme">{project.title}</h1>
          <p className="text-sm text-gris-light">Échéance : {formatDate(project.deadline)}</p>
        </div>

        {notice && <div className={`flex items-center gap-2 rounded-xl border p-3 text-sm ${notice.kind === "ok" ? "border-emerald-900/50 bg-emerald-950/40 text-emerald-200" : "border-red-900/50 bg-red-950/40 text-red-200"}`}>{notice.kind === "ok" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}{notice.text}</div>}

        {/* Avancement */}
        <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
          <div className="mb-3 text-xs uppercase tracking-wide text-gris-light">Avancement</div>
          <div className="flex flex-wrap gap-1.5">
            {STAGES.map((s) => {
              const st = project.stages.find((x) => x.code === s);
              const cls = st?.status === "DONE" ? "border-emerald-700/50 bg-emerald-950/30 text-emerald-300"
                : s === project.currentStage ? "border-or bg-or/20 text-or"
                : "border-gris-dark/40 bg-noir-3 text-gris";
              return <span key={s} className={`rounded-full border px-2.5 py-1 text-[11px] ${cls}`}>{STAGE_LABELS[s]}</span>;
            })}
          </div>
        </div>

        {/* Documents à approuver */}
        <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-blanc-creme"><FileCheck2Icon />Documents à approuver ({docsToApprove.length})</div>
          {docsToApprove.length === 0 && <div className="text-xs text-gris">Rien à approuver pour le moment.</div>}
          <div className="space-y-2">
            {docsToApprove.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-900/40 bg-amber-950/20 p-3">
                <div className="text-sm text-blanc-creme">
                  {DOCUMENT_KIND_LABELS[d.kind] || d.kind} <span className="text-gris">v{d.version}</span>
                  <div className="text-xs text-gris-light">partagé le {formatDate(d.sharedAt)}</div>
                </div>
                <div className="flex items-center gap-2">
                  <PdfLink docId={d.id} />
                  <button onClick={() => doDecision(d.id, "APPROVE")} disabled={busy === `d-${d.id}`} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"><CheckCircle2 className="h-3.5 w-3.5" />Approuver</button>
                  <button onClick={() => doDecision(d.id, "REJECT")} disabled={busy === `d-${d.id}`} className="inline-flex items-center gap-1 rounded-lg border border-red-800 px-3 py-1.5 text-xs text-red-300 hover:bg-red-950/50 disabled:opacity-40"><XCircle className="h-3.5 w-3.5" />Refuser</button>
                </div>
              </div>
            ))}
          </div>
          {project.documents.filter((d) => d.status === "APPROVED").length > 0 && (
            <div className="mt-4 border-t border-gris-dark/30 pt-3">
              <div className="mb-2 text-xs uppercase tracking-wide text-gris-light">Documents approuvés</div>
              <div className="flex flex-wrap gap-2">
                {project.documents.filter((d) => d.status === "APPROVED").map((d) => (
                  <span key={d.id} className="inline-flex items-center gap-1 rounded-full border border-emerald-900/40 bg-emerald-950/30 px-2.5 py-1 text-xs text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />{DOCUMENT_KIND_LABELS[d.kind] || d.kind} v{d.version} <PdfLink docId={d.id} inline />
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Devis et paiements */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-blanc-creme"><Receipt className="h-4 w-4 text-or" />Devis</div>
            {project.quotes.length === 0 && <div className="text-xs text-gris">Aucun devis partagé.</div>}
            <div className="space-y-3">
              {project.quotes.map((q) => (
                <div key={q.id} className="rounded-lg border border-gris-dark/30 bg-noir-3 p-3 text-sm">
                  <div className="flex justify-between"><span className="text-blanc-creme">Devis v{q.version}</span><span className="font-bold text-or">{formatXOF(q.total)}</span></div>
                  <div className="mt-1 space-y-0.5 text-xs text-gris-light">{q.lines.map((l, i) => <div key={i} className="flex justify-between"><span>{l.label} × {l.qty}</span><span>{formatXOF(l.total)}</span></div>)}</div>
                  <div className="mt-1 text-[11px] text-gris">Valable jusqu&apos;au {formatDate(q.validUntil)}</div>
                  {q.status === "SENT" && (
                    <div className="mt-2 flex gap-2">
                      <button onClick={() => doQuoteDecision(q.id, "ACCEPTED")} disabled={busy === `q-${q.id}`} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">Accepter</button>
                      <button onClick={() => doQuoteDecision(q.id, "REJECTED")} disabled={busy === `q-${q.id}`} className="rounded-lg border border-red-800 px-3 py-1.5 text-xs text-red-300 disabled:opacity-40">Refuser</button>
                    </div>
                  )}
                  {q.status !== "SENT" && <div className="mt-2 text-xs text-gris-light">Statut : {q.status}</div>}
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-blanc-creme"><Wallet className="h-4 w-4 text-or" />Paiements</div>
            {project.payments.length === 0 && <div className="text-xs text-gris">Aucune échéance.</div>}
            <div className="space-y-2">
              {project.payments.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 rounded-lg border border-gris-dark/30 bg-noir-3 p-3 text-sm">
                  <div>
                    <div className="text-blanc-creme">{p.label || p.milestone}</div>
                    <div className="text-xs text-gris-light">{formatXOF(p.amount)} · {p.paidAt ? `payé le ${formatDate(p.paidAt)}` : "en attente"}</div>
                  </div>
                  {p.status === "PENDING" && (
                    <button onClick={() => doCheckout(p.id)} disabled={busy === `p-${p.id}`} className="inline-flex items-center gap-1 rounded-lg bg-or px-3 py-1.5 text-xs font-semibold text-noir-profond disabled:opacity-40">
                      <ExternalLink className="h-3.5 w-3.5" />Payer en ligne
                    </button>
                  )}
                  {p.status === "PAID" && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Messages */}
        <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-blanc-creme"><MessageSquare className="h-4 w-4 text-or" />Messages</div>
          <div className="space-y-2">
            {project.comments.length === 0 && <div className="text-xs text-gris">Aucun message.</div>}
            {project.comments.map((c) => (
              <div key={c.id} className="rounded-lg border border-gris-dark/30 bg-noir-3 p-3 text-sm">
                <div className="text-xs text-gris">{c.author?.name || "Équipe"} · {formatDate(c.createdAt)}</div>
                <p className="mt-1 text-gris-light">{c.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Écris ton message…" className="flex-1 rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2 text-sm text-blanc-creme" />
            <button onClick={doComment} disabled={busy === "c" || comment.length < 1} className="inline-flex items-center gap-1 rounded-lg bg-or px-3 py-2 text-xs font-semibold text-noir-profond disabled:opacity-40"><Send className="h-3.5 w-3.5" />Envoyer</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function FileCheck2Icon() {
  return <FileText className="h-4 w-4 text-or" />;
}

function PdfLink({ docId, inline = false }: { docId: string; inline?: boolean }) {
  const onClick = (e: React.MouseEvent) => {
    e.preventDefault();
    const token = document.cookie.match(/yehi_client_session=([^;]+)/)?.[1];
    fetch(`${(process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "")}/api/documents/${docId}/pdf`, { headers: { Authorization: `Bearer ${token || ""}` } })
      .then((r) => (r.ok ? r.blob() : Promise.reject(r)))
      .then((b) => { const url = URL.createObjectURL(b); window.open(url, "_blank"); })
      .catch(() => alert("PDF indisponible pour le moment."));
  };
  return (
    <a href="#" onClick={onClick}
      className={`inline-flex items-center gap-1 text-xs text-or hover:underline ${inline ? "" : "rounded-lg border border-gris-dark/40 px-2 py-1"}`}>
      PDF<ExternalLink className="h-3 w-3" />
    </a>
  );
}
