"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, AlertCircle, FolderKanban, FileCheck2, Wallet, LogOut } from "lucide-react";
import { clientApi, clearClientTokenCookie, formatXOF, formatDate, BackendApiError } from "@/lib/projects-api";
import { STAGE_LABELS, PROJECT_STATUS_LABELS } from "@/lib/types";

type Row = {
  id: string; reference: string; type: string; title: string; status: string;
  currentStage: string; deadline: string | null;
  docsToApprove: number; pendingPayment: number | null;
  quotes: Array<{ id: string; status: string; total: number }>;
};

export default function ClientProjectsPage() {
  const [projects, setProjects] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    clientApi<{ data: Row[] }>("/api/client/projects")
      .then((d) => setProjects(d.data as unknown as Row[]))
      .catch((err) => setError(err instanceof BackendApiError ? err.message : "Erreur inattendue"))
      .finally(() => setLoading(false));
  }, []);

  const logout = () => { clearClientTokenCookie(); window.location.href = "/client/login"; };

  return (
    <div className="min-h-screen bg-noir-profond px-4 py-10">
      <div className="mx-auto max-w-4xl">
        <div className="flex items-center justify-between">
          <div>
            <span className="section-tag">Espace client</span>
            <h1 className="mt-2 font-serif text-2xl font-bold text-blanc-creme">Mes projets</h1>
          </div>
          <button onClick={logout} className="inline-flex items-center gap-1.5 rounded-lg border border-gris-dark/40 px-3 py-1.5 text-xs text-gris-light hover:text-or"><LogOut className="h-3.5 w-3.5" />Déconnexion</button>
        </div>

        {error && <div className="mt-6 flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/40 p-4 text-sm text-red-200"><AlertCircle className="h-4 w-4" />{error}</div>}

        {loading ? (
          <div className="flex items-center gap-2 py-12 text-or"><Loader2 className="h-5 w-5 animate-spin" /> Chargement…</div>
        ) : projects.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-gris-dark/30 bg-noir-2 p-12 text-center">
            <FolderKanban className="mx-auto mb-4 h-10 w-10 text-gris" />
            <p className="text-gris-light">Aucun projet pour le moment.</p>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {projects.map((p) => (
              <Link key={p.id} href={`/client/projets/${p.id}`} className="block rounded-2xl border border-gris-dark/30 bg-noir-2 p-4 transition hover:border-or/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-[10px] text-or">{p.reference} · {PROJECT_STATUS_LABELS[p.status] || p.status}</div>
                    <div className="mt-0.5 font-serif text-lg text-blanc-creme">{p.title}</div>
                    <div className="text-xs text-gris-light">Étape : {STAGE_LABELS[p.currentStage as keyof typeof STAGE_LABELS] || p.currentStage} · Échéance : {formatDate(p.deadline)}</div>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    {p.docsToApprove > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-amber-950/60 px-2.5 py-1 text-amber-300"><FileCheck2 className="h-3.5 w-3.5" />{p.docsToApprove} à approuver</span>}
                    {p.pendingPayment != null && <span className="inline-flex items-center gap-1 rounded-full bg-red-950/60 px-2.5 py-1 text-red-300"><Wallet className="h-3.5 w-3.5" />{formatXOF(p.pendingPayment)}</span>}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
