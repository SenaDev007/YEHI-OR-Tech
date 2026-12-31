"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, AlertCircle, LogIn } from "lucide-react";
import { clientApi, setClientTokenCookie, BackendApiError } from "@/lib/projects-api";

export default function ClientLoginPage() {
  const router = useRouter();
  const search = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true); setError(null);
    try {
      const d = await clientApi<{ data: { token: string } }>("/api/client/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setClientTokenCookie(d.data.token);
      router.push(search.get("redirect") || "/client");
    } catch (err) {
      setError(err instanceof BackendApiError ? err.message : "Erreur inattendue");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-noir-profond px-4">
      <div className="w-full max-w-md rounded-2xl border border-gris-dark/30 bg-noir-2 p-8">
        <h1 className="font-serif text-2xl font-bold text-blanc-creme">Espace client</h1>
        <p className="mt-1 text-sm text-gris-light">Suivi de tes projets YEHI OR Tech.</p>
        <form onSubmit={submit} className="mt-6 space-y-3">
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail" className="w-full rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2.5 text-sm text-blanc-creme" />
          <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mot de passe" className="w-full rounded-lg border border-gris-dark/40 bg-noir-3 px-3 py-2.5 text-sm text-blanc-creme" />
          {error && <div className="flex items-center gap-2 rounded-lg border border-red-900/50 bg-red-950/40 p-2.5 text-xs text-red-200"><AlertCircle className="h-3.5 w-3.5" />{error}</div>}
          <button type="submit" disabled={loading} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-or px-4 py-2.5 text-sm font-semibold text-noir-profond disabled:opacity-40">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}Se connecter
          </button>
        </form>
        <p className="mt-4 text-center text-xs text-gris">Pas encore d&apos;accès ? Il t&apos;arrive par e-mail avec l&apos;invitation à ton projet.</p>
        <p className="mt-2 text-center text-xs"><Link href="/" className="text-or hover:underline">← Retour au site</Link></p>
      </div>
    </div>
  );
}
