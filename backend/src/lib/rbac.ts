import { type Request, type Response, type NextFunction } from "express";
import { verifySession } from "../routes/auth";

/**
 * Garde de rôle (spec §2). Le rôle PM de la spec ≡ rôle RESPONSABLE existant.
 */
export type SessionUser = {
  sub: string;
  email: string;
  name: string;
  role: string;
  organizationId: string;
  customerId?: string;
};

export function getSessionUser(req: Request): SessionUser | undefined {
  return (req as unknown as { user?: SessionUser }).user;
}

/** Authentifie la requête (Bearer JWT) et peuple req.user. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) {
    return res.status(401).json({ ok: false, code: "UNAUTHENTICATED", message: "Non authentifié" });
  }
  const payload = await verifySession(auth.slice(7));
  if (!payload) {
    return res.status(401).json({ ok: false, code: "BAD_TOKEN", message: "Token invalide ou expiré" });
  }
  (req as unknown as { user: SessionUser }).user = payload as unknown as SessionUser;
  next();
}

export function requireRole(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = getSessionUser(req);
    if (!user) return res.status(401).json({ ok: false, code: "UNAUTHENTICATED", message: "Non authentifié" });
    if (!roles.includes(user.role)) {
      return res.status(403).json({ ok: false, code: "FORBIDDEN", message: "Accès refusé" });
    }
    next();
  };
}

export const ROLES = {
  ADMIN: "ADMIN",
  PM: "RESPONSABLE", // chef de projet
  CLIENT: "CLIENT",
} as const;

/** Formats d'erreur uniformes : { ok:false, code, message, details? } */
export function error(res: Response, status: number, code: string, message: string, details?: unknown) {
  return res.status(status).json({ ok: false, code, message, ...(details !== undefined ? { details } : {}) });
}
