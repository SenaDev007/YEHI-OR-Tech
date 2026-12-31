"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import { clientApi, setClientTokenCookie, BackendApiError } from "@/lib/projects-api";

function InvitationForm() {
  const router = useRouter();
  const search = useSearchParams();
  const token = search.get("token") || "";
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true); setError(null);
    try {
      const d = await clientApi<{ data: { token: string } }>("/api/client/accept-invitation", {
        method: "POST",
        body: JSON.stringify({ token, name, password }),
      });
      setClientTokenCookie(d.data.token);
      setDone(true);
      router.push("/client");
    } catch (err) {
      setError(err instanceof BackendApiError ? err.message : "Erreur inattendue");
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="text-center text-sm text-red-200">
        <AlertCircle className="mx-auto mb-2 h-6 w-6" />Lien d&apos;invitation incomplet.
      </div>
    );
  }

  return (
    <>
      <h1 className="font-serif text-2xl font-bold text-blanc-creme">Crée ton accès</h1>
      <p className="mt-1 text-sm text-gris-light">Choisis ton nom et ton mot de passe pour activer ton espace client.</p>
      <form onSubmit={submit} className="mt-6 space-y-3">
        <input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ton nom complet" className="w-full rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2.5 text-sm text-blanc-creme" />
        <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mot de passe (8 caractères min.)" className="w-full rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2.5 text-sm text-blanc-creme" />
        {error && <div className="flex items-center gap-2 rounded-lg border border-red-900/50 bg-red-950/40 p-2.5 text-xs text-red-200"><AlertCircle className="h-3.5 w-3.5" />{error}</div>}
        {done && <div className="flex items-center gap-2 rounded-lg border border-emerald-900/50 bg-emerald-950/40 p-2.5 text-xs text-emerald-200"><CheckCircle2 className="h-3.5 w-3.5" />Compte créé ! Redirection…</div>}
        <button type="submit" disabled={loading} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-or px-4 py-2.5 text-sm font-semibold text-noir-profond disabled:opacity-40">
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}Activer mon accès
        </button>
      </form>
    </>
  );
}

export default function InvitationPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-noir-profond px-4">
      <div className="w-full max-w-md rounded-2xl border border-gris-dark/30 bg-noir-2 p-8">
        <Suspense fallback={<div className="text-center text-sm text-gris-light">Chargement…</div>}>
          <InvitationForm />
        </Suspense>
      </div>
    </div>
  );
}
