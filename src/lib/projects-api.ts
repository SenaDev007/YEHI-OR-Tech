"use client";

/**
 * Client API du module Projets — appelle le backend Railway
 * (NEXT_PUBLIC_API_URL = https://backend.yehiortech.com) avec le jeton de
 * session (manager : yehi_manager_session, client : yehi_client_session).
 * Erreurs : { ok:false, code, message, details }.
 */
const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

export class BackendApiError extends Error {
  status?: number;
  code?: string;
  details?: unknown;
  constructor(message: string, status?: number, code?: string, details?: unknown) {
    super(message);
    this.name = "BackendApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function getToken(client = false): string | null {
  if (typeof document === "undefined") return null;
  const name = client ? "yehi_client_session" : "yehi_manager_session";
  const match = document.cookie.match(new RegExp(`${name}=([^;]+)`));
  return match ? match[1] : null;
}

export function setClientTokenCookie(token: string) {
  if (typeof document === "undefined") return;
  const secure = typeof window !== "undefined" && window.location.protocol === "https:";
  document.cookie = `yehi_client_session=${token}; path=/; max-age=${60 * 60 * 24 * 7}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function clearClientTokenCookie() {
  if (typeof document === "undefined") return;
  document.cookie = `yehi_client_session=; path=/; max-age=0`;
}

async function request<T>(path: string, options: RequestInit, client: boolean): Promise<T> {
  const token = getToken(client);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers as Record<string, string>),
      },
      signal: controller.signal,
      credentials: "omit",
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new BackendApiError("Le serveur met trop de temps à répondre. Réessaie.", 408);
    }
    throw new BackendApiError("Impossible de joindre l'API. Vérifie ta connexion.", 0);
  } finally {
    clearTimeout(timer);
  }

  let data: Record<string, unknown>;
  try {
    data = await res.json();
  } catch {
    throw new BackendApiError("Réponse invalide de l'API.", res.status);
  }
  if (!res.ok || data.ok === false) {
    const message = (data.message as string) || (data.error as string) || "Erreur serveur";
    throw new BackendApiError(message, res.status, data.code as string, data.details);
  }
  return data as T;
}

/** Manager (ADMIN/RESPONSABLE) */
export function staffApi<T = { ok: boolean; data: unknown }>(path: string, options: RequestInit = {}): Promise<T> {
  return request<T>(path, options, false);
}

/** Portail client */
export function clientApi<T = { ok: boolean; data: unknown }>(path: string, options: RequestInit = {}): Promise<T> {
  return request<T>(path, options, true);
}

export function formatXOF(amount: number | null | undefined): string {
  if (amount == null) return "—";
  return new Intl.NumberFormat("fr-FR").format(amount) + " FCFA";
}

export function formatDate(d: string | Date | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}
