/**
 * Machine à états du module Projets (spec §4).
 * Fonctions pures (testées) + helpers transactionnels.
 */

export const STAGES = [
  "QUALIFICATION",
  "DISCOVERY",
  "SPEC",
  "DESIGN",
  "QUOTE",
  "DEVELOPMENT",
  "ACCEPTANCE",
  "DELIVERY",
  "MAINTENANCE",
] as const;

export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  QUALIFICATION: "Qualifier",
  DISCOVERY: "Comprendre",
  SPEC: "Cahier des charges",
  DESIGN: "Conception",
  QUOTE: "Devis et contrat",
  DEVELOPMENT: "Développement",
  ACCEPTANCE: "Recette",
  DELIVERY: "Mise en ligne et formation",
  MAINTENANCE: "Maintenance",
};

export const PROJECT_TYPES = [
  "ONE_PAGE", "LANDING", "VITRINE", "PORTFOLIO",
  "BLOG", "INSTITUTIONNEL", "CATALOGUE",
  "ECOMMERCE", "DONS",
  "WEBAPP", "SAAS", "MARKETPLACE", "PWA",
] as const;

export type ProjectType = (typeof PROJECT_TYPES)[number];

export const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  ONE_PAGE: "One-page",
  LANDING: "Landing page",
  VITRINE: "Site vitrine",
  PORTFOLIO: "Portfolio",
  BLOG: "Blog",
  INSTITUTIONNEL: "Site institutionnel",
  CATALOGUE: "Catalogue",
  ECOMMERCE: "E-commerce",
  DONS: "Plateforme de dons",
  WEBAPP: "Application web",
  SAAS: "Plateforme SaaS",
  MARKETPLACE: "Marketplace",
  PWA: "PWA",
};

/** Niveau de conception (spec §3) */
export function designLevel(type: ProjectType): 1 | 1.5 | 2 | 3 {
  if (type === "ECOMMERCE" || type === "DONS") return 2;
  if (type === "WEBAPP" || type === "SAAS" || type === "MARKETPLACE" || type === "PWA") return 3;
  if (type === "BLOG" || type === "INSTITUTIONNEL" || type === "CATALOGUE") return 1.5;
  return 1;
}

/** Documents de conception requis par niveau (spec §3) */
export const DESIGN_DOCS: Record<1 | 1.5 | 2 | 3, string[]> = {
  1: ["SITEMAP", "CONTENT_PLAN"],
  1.5: ["SITEMAP", "CONTENT_PLAN"],
  2: ["SITEMAP", "CONTENT_PLAN", "USE_CASES", "DATA_MODEL", "SEQUENCES"],
  3: ["USE_CASES", "DATA_MODEL", "SEQUENCES", "ARCHITECTURE"],
};

/** Kinds de documents (spec §5) */
export const DOCUMENT_KINDS = [
  "DISCOVERY_REPORT", "SPEC", "SITEMAP", "CONTENT_PLAN", "USE_CASES",
  "DATA_MODEL", "SEQUENCES", "ARCHITECTURE", "CONTRACT",
  "ACCEPTANCE_REPORT", "HANDOVER",
] as const;

export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = {
  DISCOVERY_REPORT: "Compte rendu de découverte",
  SPEC: "Cahier des charges",
  SITEMAP: "Arborescence",
  CONTENT_PLAN: "Plan de contenus",
  USE_CASES: "Cas d'utilisation",
  DATA_MODEL: "Modèle de données",
  SEQUENCES: "Séquences critiques",
  ARCHITECTURE: "Architecture",
  CONTRACT: "Contrat",
  ACCEPTANCE_REPORT: "Procès-verbal de recette",
  HANDOVER: "Liste de remise",
};

export const DOC_STATUSES = ["DRAFT", "IN_REVIEW", "SHARED", "APPROVED", "REJECTED", "SUPERSEDED"] as const;
export type DocumentStatus = (typeof DOC_STATUSES)[number];

export const DOC_STATUS_LABELS: Record<DocumentStatus, string> = {
  DRAFT: "Brouillon",
  IN_REVIEW: "En relecture",
  SHARED: "Partagé au client",
  APPROVED: "Approuvé",
  REJECTED: "Refusé",
  SUPERSEDED: "Remplacé",
};

export const PROJECT_STATUSES = ["ACTIVE", "ON_HOLD", "CANCELLED", "COMPLETED"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  ACTIVE: "Actif",
  ON_HOLD: "En pause",
  CANCELLED: "Annulé",
  COMPLETED: "Terminé",
};

export const STAGE_STATUSES = ["LOCKED", "IN_PROGRESS", "WAITING_CLIENT", "DONE"] as const;
export type StageStatus = (typeof STAGE_STATUSES)[number];

export const STAGE_STATUS_LABELS: Record<StageStatus, string> = {
  LOCKED: "Verrouillée",
  IN_PROGRESS: "En cours",
  WAITING_CLIENT: "En attente client",
  DONE: "Terminée",
};

export const TASK_STATUSES = ["TODO", "DOING", "REVIEW", "DONE"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const QUOTE_STATUSES = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const PAYMENT_STATUSES = ["PENDING", "PAID", "FAILED", "CANCELLED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ISSUE_SEVERITIES = ["BLOCKING", "MAJOR", "MINOR"] as const;
export type IssueSeverity = (typeof ISSUE_SEVERITIES)[number];

export const AI_KINDS = [
  "DISCOVERY_QUESTIONS", "DISCOVERY_REPORT", "SPEC", "DESIGN", "TASKS", "TEST_CASES",
] as const;
export type AiKind = (typeof AI_KINDS)[number];

/** Types de projet qui exigent l'approbation client des maquettes (liées au plan de contenus) */
export function requiresClientDesignApproval(type: ProjectType): boolean {
  return designLevel(type) === 1 || designLevel(type) === 1.5;
}

export type WorkflowProjectShape = {
  id: string;
  type: ProjectType;
  currentStage: Stage;
  status: string;
  problem: string | null;
  decisionMaker: string | null;
  budget: number | null;
  deadline: Date | null;
  stages: Array<{ code: string; status: string; forcedReason: string | null }>;
  documents: Array<{ kind: string; version: number; status: string; approvedByRoles: string[] }>;
  quotes: Array<{ version: number; status: string }>;
  contractAcceptedAt: Date | null;
  payments: Array<{ milestone: string; status: string; amount: number }>;
  tasks: Array<{ status: string }>;
  issues: Array<{ severity: string; status: string }>;
  checklist: Array<{ stage: string; done: boolean }>;
  qualificationDecision: string | null; // 'accepte' | 'refuse' | null
};

/**
 * Conditions du stage courant → liste des manquantes (vide = peut avancer).
 * Pure, testée.
 */
export function missingAdvanceConditions(p: WorkflowProjectShape): string[] {
  const missing: string[] = [];
  const cur = p.currentStage;
  const latestDoc = (kind: string) =>
    [...p.documents].filter((d) => d.kind === kind).sort((a, b) => b.version - a.version)[0];
  const latestQuote = [...p.quotes].sort((a, b) => b.version - a.version)[0];

  switch (cur) {
    case "QUALIFICATION": {
      if (!p.problem || p.problem.trim().length === 0) missing.push("Problème à résoudre renseigné");
      if (!p.decisionMaker || p.decisionMaker.trim().length === 0) missing.push("Décideur identifié");
      if (p.budget == null || p.budget <= 0) missing.push("Budget renseigné");
      if (!p.deadline) missing.push("Délai souhaité renseigné");
      if (p.qualificationDecision !== "accepte") missing.push("Décision de qualification « accepté »");
      break;
    }
    case "DISCOVERY": {
      const d = latestDoc("DISCOVERY_REPORT");
      if (!d || d.status !== "APPROVED" || !d.approvedByRoles.includes("CLIENT")) missing.push("Compte rendu de découverte approuvé par le client");
      break;
    }
    case "SPEC": {
      const d = latestDoc("SPEC");
      if (!d || d.status !== "APPROVED" || !d.approvedByRoles.includes("CLIENT")) missing.push("Cahier des charges approuvé par le client");
      break;
    }
    case "DESIGN": {
      const level = designLevel(p.type);
      const docs = DESIGN_DOCS[level];
      for (const kind of docs) {
        const d = latestDoc(kind);
        if (!d || d.status !== "APPROVED" || !d.approvedByRoles.some((r) => r === "RESPONSABLE" || r === "ADMIN")) {
          missing.push(`${DOCUMENT_KIND_LABELS[kind]} approuvé par le PM`);
        }
      }
      if (requiresClientDesignApproval(p.type)) {
        const cp = latestDoc("CONTENT_PLAN");
        if (!cp || cp.status !== "APPROVED" || !cp.approvedByRoles.includes("CLIENT")) missing.push("Plan de contenus (et maquettes liées) approuvé par le client");
      }
      break;
    }
    case "QUOTE": {
      if (!latestQuote || latestQuote.status !== "ACCEPTED") missing.push("Devis accepté");
      if (!p.contractAcceptedAt) missing.push("Contrat accepté");
      const first = p.payments.find((pm) => pm.milestone === "START" && pm.status === "PAID");
      if (!first) missing.push("Premier paiement reçu");
      break;
    }
    case "DEVELOPMENT": {
      const open = p.tasks.filter((t) => t.status !== "DONE").length;
      if (p.tasks.length === 0) missing.push("Tâches créées");
      if (open > 0) missing.push(`${open} tâche(s) non terminée(s)`);
      break;
    }
    case "ACCEPTANCE": {
      const blocking = p.issues.filter((i) => i.severity === "BLOCKING" && i.status === "OPEN").length;
      if (blocking > 0) missing.push(`${blocking} anomalie(s) bloquante(s) ouverte(s)`);
      const pv = latestDoc("ACCEPTANCE_REPORT");
      if (!pv || pv.status !== "APPROVED" || !pv.approvedByRoles.includes("CLIENT")) missing.push("Procès-verbal de recette approuvé par le client");
      break;
    }
    case "DELIVERY": {
      const items = p.checklist.filter((c) => c.stage === "DELIVERY");
      if (items.length === 0) missing.push("Liste de remise créée");
      const undone = items.filter((c) => !c.done).length;
      if (undone > 0) missing.push(`${undone} point(s) de remise à cocher`);
      const unpaid = p.payments.filter((pm) => pm.status !== "PAID" && pm.status !== "CANCELLED").length;
      if (unpaid > 0) missing.push(`${unpaid} paiement(s) non soldé(s)`);
      break;
    }
    case "MAINTENANCE": {
      missing.push("Clôture manuelle réservée à l'ADMIN (status projet COMPLETED)");
      break;
    }
  }
  return missing;
}

export function nextStage(cur: Stage): Stage | null {
  const i = STAGES.indexOf(cur);
  if (i < 0 || i >= STAGES.length - 1) return null;
  return STAGES[i + 1];
}

/**
 * Échéancier par défaut 40/30/30 (spec §9) — arrondi sur la dernière ligne.
 * Pure, testée.
 */
export function defaultSchedule(total: number): Array<{
  milestone: "START" | "MID" | "FINAL";
  label: string;
  percent: number;
  amount: number;
}> {
  const start = Math.round(total * 0.4);
  const mid = Math.round(total * 0.3);
  const final = total - start - mid;
  return [
    { milestone: "START", label: "Démarrage (40 %)", percent: 40, amount: start },
    { milestone: "MID", label: "Mi-parcours (30 %)", percent: 30, amount: mid },
    { milestone: "FINAL", label: "Avant livraison (30 %)", percent: 30, amount: final },
  ];
}
