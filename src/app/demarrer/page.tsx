"use client";

import { useState } from "react";
import { Loader2, CheckCircle2, AlertCircle, Rocket, ShieldCheck } from "lucide-react";
import { PROJECT_TYPES, PROJECT_TYPE_LABELS } from "@/lib/types";

/**
 * Page publique « Démarrer un projet » (spec §7.3).
 * Piège antispam `website` (champ caché, doit rester vide) —
 * jamais rendu visuellement pour les lecteurs d'écran légitimes (aria-hidden).
 */
export default function DemarrerPage() {
  const [form, setForm] = useState({
    name: "", company: "", email: "", phone: "", type: "", problem: "",
    budget: "", deadline: "", consent: false, website: "",
  });
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const set = (k: keyof typeof form, v: string | boolean) => setForm({ ...form, [k]: v });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true); setError(null);
    try {
      const res = await fetch("/api/public/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          budget: form.budget ? Number(form.budget) : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || "Erreur d'envoi");
      setDone(data.data?.number || "OK");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur d'envoi");
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center">
        <CheckCircle2 className="mx-auto mb-4 h-14 w-14 text-emerald-400" />
        <h1 className="font-serif text-3xl font-bold text-blanc-creme">Demande enregistrée !</h1>
        <p className="mt-2 text-gris-light">
          Ton dossier <span className="font-mono text-or">{done}</span> est arrivé chez nous.
          Un chef de projet te contacte sous 24 h ouvrées pour la qualification.
        </p>
        <a href="/" className="mt-6 inline-block rounded-lg bg-or px-5 py-2.5 text-sm font-semibold text-noir-profond">Retour au site</a>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-16">
      <span className="section-tag">Démarrer un projet</span>
      <h1 className="mt-3 font-serif text-3xl font-bold text-blanc-creme">Parle-nous de ton projet</h1>
      <p className="mt-2 text-sm text-gris-light">
        Réponds aux questions essentielles : plus ta fiche est précise, plus vite on avance.
        Un chef de projet qualifie chaque demande avant le lancement.
      </p>

      <form onSubmit={submit} className="mt-8 space-y-4 rounded-2xl border border-gris-dark/30 bg-noir-2 p-6">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Ton nom *" value={form.name} onChange={(v) => set("name", v)} required />
          <Field label="Entreprise / organisation" value={form.company} onChange={(v) => set("company", v)} />
          <Field label="E-mail *" type="email" value={form.email} onChange={(v) => set("email", v)} required />
          <Field label="Téléphone / WhatsApp" value={form.phone} onChange={(v) => set("phone", v)} />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-gris-light">Type de projet *</label>
          <div className="flex flex-wrap gap-2">
            {PROJECT_TYPES.map((t) => (
              <button type="button" key={t} onClick={() => set("type", t)}
                className={`rounded-full border px-3 py-1.5 text-xs transition ${form.type === t ? "border-or bg-or/20 text-or" : "border-gris-dark/40 text-gris-light hover:text-blanc-creme"}`}>
                {PROJECT_TYPE_LABELS[t]}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-gris-light">Quel problème ce projet doit-il résoudre ? *</label>
          <textarea required minLength={10} rows={5} value={form.problem} onChange={(e) => set("problem", e.target.value)}
            placeholder="Ex. : je veux vendre mes pagnes en ligne avec paiement Mobile Money…" className="w-full rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2.5 text-sm text-blanc-creme placeholder:text-gris" />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Budget indicatif (FCFA)" type="number" value={form.budget} onChange={(v) => set("budget", v)} placeholder="500000" />
          <Field label="Délai souhaité" value={form.deadline} onChange={(v) => set("deadline", v)} placeholder="ex. : avant juin 2027" />
        </div>

        {/* Piège antispam — champ caché, doit rester vide */}
        <div aria-hidden="true" className="hidden">
          <label>Site web</label>
          <input tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => set("website", e.target.value)} />
        </div>

        <label className="flex items-start gap-3 text-xs text-gris-light">
          <input type="checkbox" checked={form.consent} onChange={(e) => set("consent", e.target.checked)} className="mt-0.5 accent-[#C8A04B]" />
          <span>J&apos;accepte que mes informations soient utilisées pour traiter ma demande (consentement horodaté). Consulte notre <a href="/confidentialite" className="text-or hover:underline">politique de confidentialité</a>.</span>
        </label>

        {error && <div className="flex items-center gap-2 rounded-lg border border-red-900/50 bg-red-950/40 p-3 text-xs text-red-200"><AlertCircle className="h-4 w-4" />{error}</div>}

        <button type="submit" disabled={loading || !form.type || !form.consent}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-or px-5 py-3 text-sm font-semibold text-noir-profond transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
          Envoyer ma demande
        </button>
        <p className="flex items-center gap-1.5 text-[11px] text-gris"><ShieldCheck className="h-3.5 w-3.5" />Tes coordonnées restent confidentielles et servent uniquement à qualifier ta demande.</p>
      </form>
    </div>
  );
}

function Field({ label, value, onChange, type = "text", required = false, placeholder }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; required?: boolean; placeholder?: string;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-gris-light">{label}</label>
      <input type={type} required={required} value={value} placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2.5 text-sm text-blanc-creme placeholder:text-gris" />
    </div>
  );
}
