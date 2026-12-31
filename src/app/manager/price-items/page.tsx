"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, AlertCircle, Plus, Trash2, Save, Tag } from "lucide-react";
import { staffApi, formatXOF, BackendApiError } from "@/lib/projects-api";
import { PROJECT_TYPES, PROJECT_TYPE_LABELS } from "@/lib/types";

type PriceItem = {
  id: string; code: string; label: string; unit: string; unitPrice: number;
  projectTypes: string[]; active: boolean;
};

const EMPTY = { code: "", label: "", unit: "forfait", unitPrice: 0, projectTypes: [] as string[] };

export default function PriceItemsPage() {
  const [items, setItems] = useState<PriceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY });

  const load = useCallback(async () => {
    try {
      const d = await staffApi<{ data: PriceItem[] }>("/api/price-items");
      setItems(d.data as unknown as PriceItem[]);
      setError(null);
    } catch (err) {
      setError(err instanceof BackendApiError ? err.message : "Erreur inattendue");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const run = async (key: string, fn: () => Promise<string>) => {
    setBusy(key); setNotice(null);
    try { const m = await fn(); if (m) setNotice({ kind: "ok", text: m }); await load(); }
    catch (err) { setNotice({ kind: "err", text: err instanceof BackendApiError ? err.message : "Erreur inattendue" }); }
    finally { setBusy(null); }
  };

  const doCreate = () => run("create", async () => {
    await staffApi("/api/price-items", { method: "POST", body: JSON.stringify(form) });
    setForm({ ...EMPTY });
    return "Ligne ajoutée.";
  });

  const doUpdate = (item: PriceItem, patch: Partial<PriceItem>) => run(`u-${item.id}`, async () => {
    await staffApi(`/api/price-items/${item.id}`, { method: "PATCH", body: JSON.stringify(patch) });
    return "";
  });

  const doDeactivate = (item: PriceItem) => run(`d-${item.id}`, async () => {
    await staffApi(`/api/price-items/${item.id}`, { method: "DELETE" });
    return "Ligne désactivée.";
  });

  return (
    <div className="space-y-6">
      <div>
        <span className="section-tag">Tarifs</span>
        <h1 className="mt-3 font-serif text-3xl font-bold text-blanc-creme">Grille de tarifs</h1>
        <p className="mt-1 text-sm text-gris-light">Codes et prix utilisés pour composer les devis. Montants en XOF, entiers.</p>
      </div>

      {error && <div className="flex items-center gap-2 rounded-xl border border-red-900/50 bg-red-950/40 p-4 text-sm text-red-200"><AlertCircle className="h-4 w-4" />{error}</div>}
      {notice && <div className={`rounded-xl border p-3 text-sm ${notice.kind === "ok" ? "border-emerald-900/50 bg-emerald-950/40 text-emerald-200" : "border-red-900/50 bg-red-950/40 text-red-200"}`}>{notice.text}</div>}

      <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-4">
        <div className="mb-3 text-sm font-semibold text-blanc-creme">Nouvelle ligne</div>
        <div className="flex flex-wrap items-center gap-2">
          <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="CODE-MAJUSCULES" className="w-44 rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2 font-mono text-sm text-blanc-creme" />
          <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Libellé" className="w-56 rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2 text-sm text-blanc-creme" />
          <input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="Unité" className="w-24 rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2 text-sm text-blanc-creme" />
          <input type="number" value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: Number(e.target.value) || 0 })} placeholder="Prix XOF" className="w-32 rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2 text-sm text-blanc-creme" />
          <select value={form.projectTypes[0] || ""} onChange={(e) => setForm({ ...form, projectTypes: e.target.value ? [e.target.value] : [] })} className="w-44 rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2 text-sm text-blanc-creme">
            <option value="">Tous types</option>
            {PROJECT_TYPES.map((t) => <option key={t} value={t}>{PROJECT_TYPE_LABELS[t]}</option>)}
          </select>
          <button onClick={doCreate} disabled={busy === "create" || form.code.length < 2 || form.unitPrice <= 0} className="inline-flex items-center gap-1.5 rounded-lg bg-or px-3 py-2 text-xs font-semibold text-noir-profond disabled:opacity-40"><Plus className="h-3.5 w-3.5" />Ajouter</button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-or"><Loader2 className="h-5 w-5 animate-spin" /> Chargement…</div>
      ) : (
        <div className="rounded-2xl border border-gris-dark/30 bg-noir-2">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gris-dark/30 text-left text-xs uppercase tracking-wide text-gris-light">
                <th className="px-4 py-3">Code</th><th className="px-4 py-3">Libellé</th><th className="px-4 py-3">Unité</th><th className="px-4 py-3">Prix</th><th className="px-4 py-3">Types</th><th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className={`border-b border-gris-dark/20 last:border-0 ${item.active ? "" : "opacity-40"}`}>
                  <td className="px-4 py-2.5 font-mono text-xs text-or">{item.code}</td>
                  <td className="px-4 py-2.5 text-blanc-creme">{item.label}</td>
                  <td className="px-4 py-2.5 text-gris-light">{item.unit}</td>
                  <td className="px-4 py-2.5">
                    <input type="number" defaultValue={item.unitPrice} onBlur={(e) => { const v = Number(e.target.value); if (v && v !== item.unitPrice) void doUpdate(item, { unitPrice: v }); }} className="w-28 rounded border border-gris-dark/40 bg-noir-3 px-2 py-1 text-blanc-creme" />
                  </td>
                  <td className="px-4 py-2.5 text-xs text-gris-light">{item.projectTypes.length ? item.projectTypes.map((t) => PROJECT_TYPE_LABELS[t as keyof typeof PROJECT_TYPE_LABELS] || t).join(", ") : "Tous"}</td>
                  <td className="px-4 py-2.5 text-right">
                    {item.active && <button onClick={() => void doDeactivate(item)} className="text-gris hover:text-red-400" title="Désactiver"><Trash2 className="h-4 w-4" /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="flex items-center gap-2 text-xs text-amber-400/80"><Tag className="h-3.5 w-3.5" /> Grille d&apos;exemple seedée « À REMPLACER » par les tarifs réels de l&apos;agence.</p>
    </div>
  );
}
