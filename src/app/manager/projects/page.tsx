"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Loader2, AlertCircle, FolderKanban, LayoutGrid, List, RefreshCw,
  Clock, Ban, Wallet, Inbox,
} from "lucide-react";
import { staffApi, formatXOF, formatDate, BackendApiError } from "@/lib/projects-api";
import {
  PROJECT_TYPES, PROJECT_TYPE_LABELS, STAGES, STAGE_LABELS,
  PROJECT_STATUS_LABELS,
} from "@/lib/types";

type ProjectRow = {
  id: string; reference: string; type: string; title: string; status: string;
  currentStage: string; budget: number | null; deadline: string | null; updatedAt: string;
  customer: { name: string } | null; owner: { name: string } | null;
  pendingPayments: number;
};

type Dashboard = {
  total: number;
  byStage: Record<string, number>;
  blocked: Array<{ id: string; reference: string; title: string; reason: string }>;
  pendingPaymentsTotal: number;
  pendingPayments: Array<{ projectId: string; reference: string; title: string; amount: number; customer: string }>;
};

export default function ProjectsPage() {
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"list" | "kanban">("list");
  const [filters, setFilters] = useState({ type: "", stage: "", status: "", search: "" });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [d1, d2] = await Promise.all([
        staffApi<{ data: ProjectRow[] }>("/api/projects?limit=100"),
        staffApi<{ data: Dashboard }>("/api/projects/dashboard"),
      ]);
      setProjects(d1.data as unknown as ProjectRow[]);
      setDash(d2.data as unknown as Dashboard);
    } catch (err) {
      setError(err instanceof BackendApiError ? err.message : "Erreur inattendue");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const filtered = useMemo(() => projects.filter((p) => {
    if (filters.type && p.type !== filters.type) return false;
    if (filters.stage && p.currentStage !== filters.stage) return false;
    if (filters.status && p.status !== filters.status) return false;
    if (filters.search && !(`${p.title} ${p.reference}`.toLowerCase().includes(filters.search.toLowerCase()))) return false;
    return true;
  }), [projects, filters]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="section-tag">Projets</span>
          <h1 className="mt-3 font-serif text-3xl font-bold text-blanc-creme">Suivi des projets</h1>
          <p className="mt-1 text-sm text-gris-light">De la demande à la maintenance — chaque projet client suit les étapes du processus.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => void load()} className="rounded-lg border border-gris-dark/40 p-2 text-gris-light hover:text-or" aria-label="Rafraîchir">
            <RefreshCw className="h-4 w-4" />
          </button>
          <div className="flex rounded-lg border border-gris-dark/40 bg-noir-2 p-0.5">
            <button onClick={() => setView("list")} className={`rounded-md px-3 py-1.5 text-xs ${view === "list" ? "bg-or/20 text-or" : "text-gris-light"}`}><List className="mr-1 inline h-3.5 w-3.5" />Liste</button>
            <button onClick={() => setView("kanban")} className={`rounded-md px-3 py-1.5 text-xs ${view === "kanban" ? "bg-or/20 text-or" : "text-gris-light"}`}><LayoutGrid className="mr-1 inline h-3.5 w-3.5" />Kanban</button>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/40 p-4 text-sm text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0" />{error}
        </div>
      )}

      {/* Tableau de bord */}
      {dash && (
        <div className="grid gap-4 md:grid-cols-3">
          <DashCard icon={<FolderKanban className="h-5 w-5" />} title="Projets actifs" value={String(dash.total)} sub={`${Object.values(dash.byStage).reduce((a, b) => a + b, 0)} au total`} />
          <DashCard icon={<Ban className="h-5 w-5" />} title="Projets bloqués" value={String(dash.blocked.length)} sub={dash.blocked.slice(0, 3).map((b) => `${b.reference} : ${b.reason}`).join(" · ") || "Aucun"} href="/manager/projects" />
          <DashCard icon={<Wallet className="h-5 w-5" />} title="Paiements en attente" value={formatXOF(dash.pendingPaymentsTotal)} sub={`${dash.pendingPayments.length} échéance(s)`} />
        </div>
      )}

      {/* Répartition par étape */}
      {dash && (
        <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
          <div className="mb-3 text-xs uppercase tracking-wide text-gris-light">Projets par étape</div>
          <div className="flex flex-wrap gap-2">
            {STAGES.map((s) => (
              <div key={s} className="rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2 text-xs">
                <span className="text-gris-light">{STAGE_LABELS[s]}</span>
                <span className="ml-2 font-bold text-or">{dash.byStage[s] || 0}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filtres */}
      <div className="flex flex-wrap gap-2">
        <input value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} placeholder="Rechercher…" className="w-48 rounded-lg border border-gris-dark/40 bg-noir-2 px-3 py-2 text-sm text-blanc-creme placeholder:text-gris" />
        <select value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })} className="rounded-lg border border-gris-dark/40 bg-noir-2 px-3 py-2 text-sm text-blanc-creme">
          <option value="">Tous les types</option>
          {PROJECT_TYPES.map((t) => <option key={t} value={t}>{PROJECT_TYPE_LABELS[t]}</option>)}
        </select>
        <select value={filters.stage} onChange={(e) => setFilters({ ...filters, stage: e.target.value })} className="rounded-lg border border-gris-dark/40 bg-noir-2 px-3 py-2 text-sm text-blanc-creme">
          <option value="">Toutes les étapes</option>
          {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
        </select>
        <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className="rounded-lg border border-gris-dark/40 bg-noir-2 px-3 py-2 text-sm text-blanc-creme">
          <option value="">Tous les statuts</option>
          {Object.entries(PROJECT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-or"><Loader2 className="h-5 w-5 animate-spin" /> Chargement…</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-12 text-center">
          <Inbox className="mx-auto mb-4 h-10 w-10 text-gris" />
          <p className="text-gris-light">Aucun projet. Crée-en un depuis un lead ou via l&apos;API.</p>
        </div>
      ) : view === "list" ? (
        <div className="overflow-x-auto rounded-2xl border border-gris-dark/30 bg-noir-2">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-gris-dark/30 text-left text-xs uppercase tracking-wide text-gris-light">
                <th className="px-4 py-3">Référence</th>
                <th className="px-4 py-3">Projet</th>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">Étape</th>
                <th className="px-4 py-3">Responsable</th>
                <th className="px-4 py-3">À payer</th>
                <th className="px-4 py-3">Échéance</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="border-b border-gris-dark/20 last:border-0 hover:bg-noir-3/60">
                  <td className="px-4 py-3 font-mono text-xs text-or">{p.reference}</td>
                  <td className="px-4 py-3">
                    <Link href={`/manager/projects/${p.id}`} className="text-blanc-creme hover:text-or">
                      {p.title}<span className="ml-2 text-xs text-gris-light">{PROJECT_TYPE_LABELS[p.type as keyof typeof PROJECT_TYPE_LABELS] || p.type}</span>
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-gris-light">{p.customer?.name || "—"}</td>
                  <td className="px-4 py-3"><StageBadge stage={p.currentStage} /></td>
                  <td className="px-4 py-3 text-gris-light">{p.owner?.name || "—"}</td>
                  <td className="px-4 py-3">{p.pendingPayments > 0 ? <span className="text-amber-400">{formatXOF(p.pendingPayments)}</span> : <span className="text-gris">—</span>}</td>
                  <td className="px-4 py-3 text-gris-light">{formatDate(p.deadline)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-4">
          {STAGES.map((stage) => {
            const items = filtered.filter((p) => p.currentStage === stage);
            return (
              <div key={stage} className="min-w-[240px] flex-1 rounded-2xl border border-gris-dark/30 bg-noir-2 p-3">
                <div className="mb-3 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-gris-light">
                  {STAGE_LABELS[stage]}<span className="rounded-full bg-or/20 px-2 py-0.5 text-or">{items.length}</span>
                </div>
                <div className="space-y-2">
                  {items.length === 0 && <div className="rounded-lg border border-dashed border-gris-dark/30 p-3 text-center text-xs text-gris">—</div>}
                  {items.map((p) => (
                    <Link key={p.id} href={`/manager/projects/${p.id}`} className="block rounded-lg border border-gris-dark/40 bg-noir-3 p-3 hover:border-or/50">
                      <div className="font-mono text-[10px] text-or">{p.reference}</div>
                      <div className="mt-1 text-sm text-blanc-creme">{p.title}</div>
                      <div className="mt-1 text-xs text-gris-light">{p.customer?.name || "—"}</div>
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function DashCard({ icon, title, value, sub, href }: { icon: React.ReactNode; title: string; value: string; sub?: string; href?: string }) {
  const inner = (
    <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
      <div className="flex items-center gap-2 text-gris-light">{icon}<span className="text-xs uppercase tracking-wide">{title}</span></div>
      <div className="mt-2 font-serif text-2xl font-bold text-or">{value}</div>
      {sub && <div className="mt-1 truncate text-xs text-gris">{sub}</div>}
    </div>
  );
  return href ? <Link href={href} className="block transition hover:border-or/40">{inner}</Link> : inner;
}

function StageBadge({ stage }: { stage: string }) {
  const labels: Record<string, string> = STAGE_LABELS;
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-gris-dark/40 bg-noir-3 px-2 py-0.5 text-xs text-gris-light">
      <Clock className="h-3 w-3 text-or" />
      {labels[stage] || stage}
    </span>
  );
}
