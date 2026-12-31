import { describe, it, expect } from "vitest";
import {
  missingAdvanceConditions, defaultSchedule, designLevel, DESIGN_DOCS,
  requiresClientDesignApproval, nextStage,
  type WorkflowProjectShape,
} from "../lib/workflow";

function shape(overrides: Partial<WorkflowProjectShape> = {}): WorkflowProjectShape {
  return {
    id: "p1", type: "VITRINE", currentStage: "QUALIFICATION", status: "ACTIVE",
    problem: "Un problème", decisionMaker: "Le directeur", budget: 500_000, deadline: new Date("2027-06-30"),
    stages: [], documents: [], quotes: [], contractAcceptedAt: null,
    payments: [], tasks: [], issues: [], checklist: [], qualificationDecision: null,
    ...overrides,
  };
}

describe("machine à états — conditions (spec §4)", () => {
  it("QUALIFICATION exige fiche complète + décision accepté", () => {
    const missing = missingAdvanceConditions(shape({ qualificationDecision: null }));
    expect(missing).toContain("Décision de qualification « accepté »");
    expect(missingAdvanceConditions(shape({ qualificationDecision: "accepte" }))).toHaveLength(0);
    expect(missingAdvanceConditions(shape({ problem: null }))).toContain("Problème à résoudre renseigné");
    expect(missingAdvanceConditions(shape({ budget: null }))).toContain("Budget renseigné");
    expect(missingAdvanceConditions(shape({ deadline: null }))).toContain("Délai souhaité renseigné");
    expect(missingAdvanceConditions(shape({ decisionMaker: null }))).toContain("Décideur identifié");
  });

  it("DISCOVERY exige le compte rendu APPROVED", () => {
    const p = shape({ currentStage: "DISCOVERY" });
    expect(missingAdvanceConditions(p)).toContain("Compte rendu de découverte approuvé par le client");
    const ok = shape({ currentStage: "DISCOVERY", documents: [{ kind: "DISCOVERY_REPORT", version: 1, status: "APPROVED", approvedByRoles: ["CLIENT"] }] });
    expect(missingAdvanceConditions(ok)).toHaveLength(0);
  });

  it("SPEC exige la SPEC APPROVED", () => {
    const p = shape({ currentStage: "SPEC", documents: [{ kind: "DISCOVERY_REPORT", version: 1, status: "APPROVED", approvedByRoles: ["CLIENT"] }] });
    expect(missingAdvanceConditions(p)).toContain("Cahier des charges approuvé par le client");
  });

  it("DESIGN niveau 1 exige SITEMAP + CONTENT_PLAN approuvés par le PM et le client", () => {
    const p = shape({ currentStage: "DESIGN", type: "VITRINE", documents: [
      { kind: "SITEMAP", version: 1, status: "APPROVED", approvedByRoles: ["RESPONSABLE"] },
      { kind: "CONTENT_PLAN", version: 1, status: "APPROVED", approvedByRoles: [] },
    ] });
    const missing = missingAdvanceConditions(p);
    expect(missing).toContain("Plan de contenus (et maquettes liées) approuvé par le client");
    const ok = shape({ currentStage: "DESIGN", type: "VITRINE", documents: [
      { kind: "SITEMAP", version: 1, status: "APPROVED", approvedByRoles: ["RESPONSABLE"] },
      { kind: "CONTENT_PLAN", version: 2, status: "APPROVED", approvedByRoles: ["RESPONSABLE", "CLIENT"] },
    ] });
    expect(missingAdvanceConditions(ok)).toHaveLength(0);
  });

  it("DESIGN niveau 3 (SaaS) exige USE_CASES, DATA_MODEL, SEQUENCES, ARCHITECTURE", () => {
    expect(DESIGN_DOCS[3]).toEqual(["USE_CASES", "DATA_MODEL", "SEQUENCES", "ARCHITECTURE"]);
    const p = shape({ currentStage: "DESIGN", type: "SAAS", documents: [
      { kind: "USE_CASES", version: 1, status: "APPROVED", approvedByRoles: ["RESPONSABLE"] },
      { kind: "DATA_MODEL", version: 1, status: "APPROVED", approvedByRoles: ["RESPONSABLE"] },
      { kind: "SEQUENCES", version: 1, status: "APPROVED", approvedByRoles: ["RESPONSABLE"] },
    ] });
    expect(missingAdvanceConditions(p)).toContain("Architecture approuvé par le PM");
  });

  it("QUOTE exige devis ACCEPTED + contrat accepté + premier paiement PAID", () => {
    const base = { currentStage: "QUOTE" as const };
    const p = shape(base);
    const m = missingAdvanceConditions(p);
    expect(m).toContain("Devis accepté");
    expect(m).toContain("Contrat accepté");
    expect(m).toContain("Premier paiement reçu");
    const ok = shape({ ...base, quotes: [{ version: 1, status: "ACCEPTED" }], contractAcceptedAt: new Date(), payments: [{ milestone: "START", status: "PAID", amount: 40 }] });
    expect(missingAdvanceConditions(ok)).toHaveLength(0);
  });

  it("DEVELOPMENT exige toutes les tâches DONE", () => {
    const p = shape({ currentStage: "DEVELOPMENT", tasks: [{ status: "DONE" }, { status: "TODO" }] });
    expect(missingAdvanceConditions(p)).toContain("1 tâche(s) non terminée(s)");
    const empty = shape({ currentStage: "DEVELOPMENT" });
    expect(missingAdvanceConditions(empty)).toContain("Tâches créées");
  });

  it("ACCEPTANCE refuse si anomalie BLOCKING ouverte ou PV non approuvé", () => {
    const p = shape({ currentStage: "ACCEPTANCE", issues: [{ severity: "BLOCKING", status: "OPEN" }, { severity: "MINOR", status: "OPEN" }] });
    expect(missingAdvanceConditions(p)).toContain("1 anomalie(s) bloquante(s) ouverte(s)");
    const ok = shape({ currentStage: "ACCEPTANCE", issues: [{ severity: "MINOR", status: "OPEN" }], documents: [{ kind: "ACCEPTANCE_REPORT", version: 1, status: "APPROVED", approvedByRoles: ["CLIENT"] }] });
    expect(missingAdvanceConditions(ok)).toHaveLength(0);
  });

  it("DELIVERY exige checklist complète et solde PAID", () => {
    const p = shape({ currentStage: "DELIVERY", checklist: [{ stage: "DELIVERY", done: true }, { stage: "DELIVERY", done: false }], payments: [{ milestone: "START", status: "PAID", amount: 40 }, { milestone: "FINAL", status: "PENDING", amount: 30 }] });
    const m = missingAdvanceConditions(p);
    expect(m).toContain("1 point(s) de remise à cocher");
    expect(m).toContain("1 paiement(s) non soldé(s)");
  });

  it("MAINTENANCE = clôture manuelle uniquement", () => {
    const p = shape({ currentStage: "MAINTENANCE" });
    expect(missingAdvanceConditions(p).length).toBeGreaterThan(0);
  });
});

describe("échéancier 40/30/30 (spec §9)", () => {
  it("somme exacte sur montants divisibles", () => {
    const s = defaultSchedule(1_000_000);
    expect(s.map((x) => x.amount)).toEqual([400_000, 300_000, 300_000]);
    expect(s.reduce((a, b) => a + b.amount, 0)).toBe(1_000_000);
  });

  it("arrondi sur la dernière ligne pour montants non divisibles", () => {
    const s = defaultSchedule(999_999);
    expect(s[0].amount).toBe(400_000); // round(399999.6)
    expect(s[1].amount).toBe(300_000);
    expect(s[2].amount).toBe(299_999); // reste
    expect(s.reduce((a, b) => a + b.amount, 0)).toBe(999_999);
    const s2 = defaultSchedule(101);
    expect(s2.reduce((a, b) => a + b.amount, 0)).toBe(101);
  });
});

describe("niveaux de conception (spec §3)", () => {
  it("mapping correct", () => {
    expect(designLevel("ONE_PAGE")).toBe(1);
    expect(designLevel("BLOG")).toBe(1.5);
    expect(designLevel("ECOMMERCE")).toBe(2);
    expect(designLevel("SAAS")).toBe(3);
    expect(requiresClientDesignApproval("VITRINE")).toBe(true);
    expect(requiresClientDesignApproval("WEBAPP")).toBe(false);
  });
});

describe("chaîne des étapes", () => {
  it("ordre complet", () => {
    expect(nextStage("QUALIFICATION")).toBe("DISCOVERY");
    expect(nextStage("DELIVERY")).toBe("MAINTENANCE");
    expect(nextStage("MAINTENANCE")).toBeNull();
  });
});
