import { PrismaClient } from "@prisma/client";

/**
 * Données de départ du module Projets (spec §15) — idempotent.
 * ⚠️ Grille de tarifs d'EXEMPLE marquée « à remplacer » — aucun faux client.
 * Usage : npx tsx prisma/seed-projects.ts
 */
const prisma = new PrismaClient();

const PRICE_ITEMS = [
  // ----- Grille d'exemple — À REMPLACER par la grille réelle de l'agence -----
  { code: "PACK-ONEPAGE", label: "Page one-page", unit: "forfait", unitPrice: 150_000, projectTypes: ["ONE_PAGE"] },
  { code: "PACK-LANDING", label: "Landing page de conversion", unit: "forfait", unitPrice: 200_000, projectTypes: ["LANDING"] },
  { code: "PACK-VITRINE", label: "Site vitrine (jusqu'à 5 pages)", unit: "forfait", unitPrice: 450_000, projectTypes: ["VITRINE"] },
  { code: "PACK-PORTFOLIO", label: "Site portfolio", unit: "forfait", unitPrice: 400_000, projectTypes: ["PORTFOLIO"] },
  { code: "PACK-BLOG", label: "Blog éditorial", unit: "forfait", unitPrice: 500_000, projectTypes: ["BLOG"] },
  { code: "PACK-INSTIT", label: "Site institutionnel", unit: "forfait", unitPrice: 650_000, projectTypes: ["INSTITUTIONNEL"] },
  { code: "PACK-CATALOGUE", label: "Catalogue produits en ligne", unit: "forfait", unitPrice: 800_000, projectTypes: ["CATALOGUE"] },
  { code: "PACK-ECOM", label: "Boutique e-commerce", unit: "forfait", unitPrice: 1_500_000, projectTypes: ["ECOMMERCE"] },
  { code: "PACK-DONS", label: "Plateforme de dons", unit: "forfait", unitPrice: 1_200_000, projectTypes: ["DONS"] },
  { code: "PACK-WEBAPP", label: "Application web métier", unit: "forfait", unitPrice: 2_500_000, projectTypes: ["WEBAPP"] },
  { code: "PACK-SAAS", label: "Plateforme SaaS (MVP)", unit: "forfait", unitPrice: 4_000_000, projectTypes: ["SAAS"] },
  { code: "PACK-MARKETPLACE", label: "Marketplace", unit: "forfait", unitPrice: 4_500_000, projectTypes: ["MARKETPLACE"] },
  { code: "PACK-PWA", label: "Application PWA", unit: "forfait", unitPrice: 2_200_000, projectTypes: ["PWA"] },
  { code: "ADD-CONCEPTION", label: "Conception allégée supplémentaire", unit: "forfait", unitPrice: 100_000, projectTypes: [] },
  { code: "ADD-CONTENU", label: "Rédaction de contenus", unit: "page", unitPrice: 75_000, projectTypes: [] },
  { code: "ADD-MAINTENANCE", label: "Maintenance mensuelle", unit: "mois", unitPrice: 50_000, projectTypes: [] },
  { code: "ADD-LOGO", label: "Identité visuelle / logo", unit: "forfait", unitPrice: 150_000, projectTypes: [] },
];

async function main() {
  console.log("🌱 Seed module Projets…");

  // Séquence des références YOT-<année>-<n>
  await prisma.$executeRawUnsafe(`CREATE SEQUENCE IF NOT EXISTS project_reference_seq START 1`);
  console.log("  ✔ séquence project_reference_seq");

  // Grille de tarifs (marquée « à remplacer »)
  for (const item of PRICE_ITEMS) {
    await prisma.priceItem.upsert({
      where: { code: item.code },
      create: item,
      update: { label: item.label, unit: item.unit, unitPrice: item.unitPrice, projectTypes: item.projectTypes },
    });
  }
  console.log(`  ✔ ${PRICE_ITEMS.length} lignes de tarifs (grille d'exemple — À REMPLACER)`);

  // Listes de contrôle types (créées à la création du projet — modèle stocké dans
  // backend/src/lib/checklist-template.ts, appliqué par la route DELIVERY)
  console.log("  ✔ modèle de liste de remise : lib/checklist-template.ts");
  console.log("  ✔ modèles de documents : lib/templates.ts (contrat, PV, remise)");

  console.log("✅ Seed terminé.");
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
