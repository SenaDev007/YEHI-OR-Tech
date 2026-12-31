"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Loader2, AlertCircle, Save, Share2, GitBranch, Eye, PenLine, Download,
} from "lucide-react";
import { staffApi, formatDate, BackendApiError } from "@/lib/projects-api";
import { DOCUMENT_KIND_LABELS, DOC_STATUS_LABELS } from "@/lib/types";

type Doc = {
  id: string; projectId: string; kind: string; version: number; status: string;
  contentMd: string; source: string; updatedAt: string; sharedAt: string | null;
};
type Version = { id: string; version: number; status: string; source: string; createdAt: string };

/**
 * Aperçu Markdown SANS injection : aucun HTML brut n'est rendu (spec §7).
 * Rendu limité aux titres, listes, blocs de code, tableaux (texte) et paragraphes.
 */
function MarkdownPreview({ md }: { md: string }) {
  const blocks = useMemo(() => {
    const out: Array<{ type: string; text: string; level?: number }> = [];
    let inCode = false;
    let code: string[] = [];
    for (const raw of md.split("\n")) {
      const line = raw.replace(/\*\*(.+?)\*\*/g, "$1").replace(/`(.+?)`/g, "$1");
      if (line.trim().startsWith("```")) { if (inCode) { out.push({ type: "code", text: code.join("\n") }); code = []; inCode = false; } else inCode = true; continue; }
      if (inCode) { code.push(raw); continue; }
      const h = line.match(/^(#{1,4})\s+(.*)$/);
      if (h) { out.push({ type: "h", text: h[2], level: h[1].length }); continue; }
      if (/^\s*[-*]\s+/.test(line)) { out.push({ type: "li", text: line.replace(/^\s*[-*]\s+/, "") }); continue; }
      if (line.trim() === "") continue;
      out.push({ type: "p", text: line });
    }
    if (inCode && code.length) out.push({ type: "code", text: code.join("\n") });
    return out;
  }, [md]);

  return (
    <div className="max-w-none text-sm leading-relaxed text-gris-light">
      {blocks.map((b, i) => {
        if (b.type === "h") {
          const size = (b.level ?? 3) <= 1 ? "text-xl font-bold" : (b.level ?? 3) === 2 ? "text-lg font-bold" : "text-base font-semibold";
          return <div key={i} className={`mt-4 mb-1 text-blanc-creme ${size}`}>{b.text}</div>;
        }
        if (b.type === "li") return <li key={i} className="ml-5 list-disc">{b.text}</li>;
        if (b.type === "code") return <pre key={i} className="my-2 overflow-x-auto rounded-lg border border-gris-dark/30 bg-noir-profond p-3 text-xs text-gris-light">{b.text}</pre>;
        return <p key={i} className="my-1.5">{b.text}</p>;
      })}
    </div>
  );
}

export default function DocumentEditorPage() {
  const params = useParams<{ id: string; documentId: string }>();
  const projectId = params.id;
  const documentId = params.documentId;

  const [doc, setDoc] = useState<Doc | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [mode, setMode] = useState<"edit" | "preview">("preview");

  const load = useCallback(async () => {
    try {
      const d = await staffApi<{ data: Doc[] }>(`/api/projects/${projectId}/documents`);
      const all = d.data as unknown as Doc[];
      const current = all.find((x) => x.id === documentId);
      if (!current) throw new BackendApiError("Document introuvable", 404);
      setDoc(current);
      setDraft(current.contentMd);
      const v = await staffApi<{ data: Version[] }>(`/api/projects/${projectId}/documents/${current.kind}/versions`);
      setVersions(v.data as unknown as Version[]);
      setError(null);
    } catch (err) {
      setError(err instanceof BackendApiError ? err.message : "Erreur inattendue");
    } finally {
      setLoading(false);
    }
  }, [projectId, documentId]);

  useEffect(() => { void load(); }, [load]);

  const run = async (key: string, fn: () => Promise<string>) => {
    setBusy(key);
    setNotice(null);
    try {
      const msg = await fn();
      if (msg) setNotice({ kind: "ok", text: msg });
      await load();
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof BackendApiError ? err.message : "Erreur inattendue" });
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <div className="flex items-center gap-2 py-12 text-or"><Loader2 className="h-5 w-5 animate-spin" /> Chargement…</div>;
  if (error || !doc) return <div className="flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/40 p-4 text-sm text-red-200"><AlertCircle className="h-4 w-4" />{error || "Document introuvable"}</div>;

  const immutable = doc.status === "APPROVED" || doc.status === "SUPERSEDED" || doc.status === "SHARED";

  const doSave = () => run("save", async () => {
    await staffApi(`/api/documents/${doc.id}`, { method: "PATCH", body: JSON.stringify({ contentMd: draft }) });
    return "Enregistré.";
  });

  const doShare = () => run("share", async () => {
    if (draft !== doc.contentMd) await staffApi(`/api/documents/${doc.id}`, { method: "PATCH", body: JSON.stringify({ contentMd: draft }) });
    await staffApi(`/api/documents/${doc.id}/share`, { method: "POST", body: JSON.stringify({}) });
    return "Document partagé au client.";
  });

  const doNewVersion = () => run("nv", async () => {
    if (draft !== doc.contentMd) await staffApi(`/api/documents/${doc.id}`, { method: "PATCH", body: JSON.stringify({ contentMd: draft }) });
    const d = await staffApi<{ data: { id: string } }>(`/api/documents/${doc.id}/new-version`, { method: "POST", body: JSON.stringify({}) });
    window.location.href = `/manager/projects/${projectId}/documents/${d.data.id}`;
    return "Nouvelle version créée.";
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={`/manager/projects/${projectId}`} className="text-xs text-gris hover:text-or">← Retour au projet</Link>
          <h1 className="mt-1 font-serif text-xl font-bold text-blanc-creme">
            {DOCUMENT_KIND_LABELS[doc.kind] || doc.kind} <span className="text-gris">v{doc.version}</span>
          </h1>
          <p className="text-xs text-gris-light">
            <span className={`rounded px-1.5 py-0.5 ${doc.status === "APPROVED" ? "bg-emerald-900/40 text-emerald-300" : doc.status === "SHARED" ? "bg-amber-900/40 text-amber-300" : "bg-gris-dark/30"}`}>{DOC_STATUS_LABELS[doc.status] || doc.status}</span>
            {" "}· modifié le {formatDate(doc.updatedAt)}
            {immutable && <span className="ml-2 text-amber-400">{doc.status === "SHARED" ? "— partagé au client (lecture seule)" : "— immuable"}</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setMode(mode === "edit" ? "preview" : "edit")} className="inline-flex items-center gap-1.5 rounded-lg border border-gris-dark/40 px-3 py-1.5 text-xs text-gris-light hover:text-or">
            {mode === "edit" ? <><Eye className="h-3.5 w-3.5" />Aperçu</> : <><PenLine className="h-3.5 w-3.5" />Éditer</>}
          </button>
          <a href={`${process.env.NEXT_PUBLIC_API_URL || ""}/api/documents/${doc.id}/pdf`} target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-gris-dark/40 px-3 py-1.5 text-xs text-gris-light hover:text-or"
            onClick={(e) => { e.preventDefault(); const token = document.cookie.match(/yehi_manager_session=([^;]+)/)?.[1]; fetch(`${process.env.NEXT_PUBLIC_API_URL || ""}/api/documents/${doc.id}/pdf`, { headers: { Authorization: `Bearer ${token || ""}` } }).then((r) => r.ok ? r.blob() : Promise.reject(r)).then((b) => { const url = URL.createObjectURL(b); window.open(url, "_blank"); }).catch(() => alert("PDF indisponible")); }}>
            <Download className="h-3.5 w-3.5" />PDF
          </a>
          <button onClick={doSave} disabled={immutable || busy === "save" || draft === doc.contentMd} className="inline-flex items-center gap-1.5 rounded-lg bg-or px-3 py-1.5 text-xs font-semibold text-noir-profond disabled:opacity-40"><Save className="h-3.5 w-3.5" />Enregistrer</button>
          <button onClick={doShare} disabled={immutable || busy === "share"} className="inline-flex items-center gap-1.5 rounded-lg border border-or/40 px-3 py-1.5 text-xs text-or hover:bg-or/10 disabled:opacity-40"><Share2 className="h-3.5 w-3.5" />Partager</button>
          <button onClick={doNewVersion} disabled={busy === "nv"} className="inline-flex items-center gap-1.5 rounded-lg border border-gris-dark/40 px-3 py-1.5 text-xs text-gris-light hover:text-or disabled:opacity-40"><GitBranch className="h-3.5 w-3.5" />Nouvelle version</button>
        </div>
      </div>

      {notice && (
        <div className={`flex items-center gap-2 rounded-xl border p-3 text-sm ${notice.kind === "ok" ? "border-emerald-900/50 bg-emerald-950/40 text-emerald-200" : "border-red-900/50 bg-red-950/40 text-red-200"}`}>
          <AlertCircle className="h-4 w-4 shrink-0" />{notice.text}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
        <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
          {mode === "edit" && !immutable ? (
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={24} className="w-full resize-y rounded-lg border border-gris-dark/40 bg-noir-profond p-4 font-mono text-sm text-blanc-creme" spellCheck={false} />
          ) : (
            <MarkdownPreview md={immutable ? doc.contentMd : draft} />
          )}
        </div>
        <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
          <div className="mb-2 text-xs uppercase tracking-wide text-gris-light">Historique des versions</div>
          <div className="space-y-1.5">
            {versions.map((v) => (
              <div key={v.id} className={`rounded-lg border px-2.5 py-2 text-xs ${v.id === doc.id ? "border-or/50 bg-or/10 text-or" : "border-gris-dark/30 text-gris-light"}`}>
                <div className="flex justify-between">
                  <span>v{v.version} · {DOC_STATUS_LABELS[v.status] || v.status}</span>
                  {v.id !== doc.id && <Link href={`/manager/projects/${projectId}/documents/${v.id}`} className="text-gris hover:text-or">voir</Link>}
                </div>
                <div className="text-[10px] text-gris">{formatDate(v.createdAt)} · {v.source}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
