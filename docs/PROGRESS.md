# PROGRESS — Module Projets & back-office YEHI OR Tech

> Journal d'exécution. En cas d'interruption, reprendre depuis ce fichier.
> Branche : `feature/projects-module` — ne pas fusionner sans accord du propriétaire.

## Phase 0 — Migration base de données (terminé 2026-12-31)

- Ancienne base : `ep-still-snow-ag1yt8ak-pooler.c-2.eu-central-1.aws.neon.tech` / `YEHI OR Tech` (PostgreSQL 17.12)
- Nouvelle base : `ep-plain-breeze-bjmui0lk-pooler.c-3.eu-west-2.aws.neon.tech` / `yehiortech` (PostgreSQL 18.7)
- Méthode : DDL extrait du catalogue source (tables, PK/UNIQUE/CHECK, defaults) → données copiées en `COPY` TSV byte-for-byte → FK + index recréés après chargement. Scripts dans `/tmp/migrate/` (hors dépôt), sauvegarde JSON complète dans `db-migration/` (workspace local).
- Vérification : 30 tables, 331 colonnes, 29 FK, 69 index identiques ; checksums md5 ligne à ligne identiques sur les 30 tables (179 lignes).
- Diff PostgreSQL 17 → 18 : les contraintes `_not_null` visibles côté destination sont la représentation native PG18 des contraintes NOT NULL (contype `n`) — sémantique identique.
- Dérive préexistante (ancienne base ≠ schéma Prisma courant) : précision timestamp, défauts DB (`gen_random_uuid()::text` sur `id`), 1 nom de FK (`saas_tenants_app_fkey`), 4 noms d'index. Sans impact applicatif. Consolidée en DEPLOY dans la migration additive du module Projets. Détail : `db-migration/schema-drift-current-vs-prisma.sql`.
- **À faire par le propriétaire (aucun accès Railway/Vercel depuis la session) :**
  1. Railway (backend) : remplacer `DATABASE_URL` par la nouvelle URL Neon puis redeployer.
  2. Vercel (front) : idem sur les variables `DATABASE_URL` si définies.
  3. Vérifier `GET https://backend.yehiortech.com/api/health` après redeploy.

## Phase 1 — Inventaire (terminé)

- Monorepo : front Next.js 14 (App Router) sur Vercel + backend Express sur Railway, Prisma 5 sur les deux (schémas dupliqués, à garder en synchro).
- Auth : JWT HS256 `jose`. Front : cookie httpOnly `yehi_manager_session` ; backend : Bearer. Rôles String validés côté app (`src/lib/types.ts`, `backend/src/lib/types.ts`).
- Le front appelle ses propres routes Vercel same-origin (`RAILWAY_API_URL=""`) ; le backend Railway expose `/api/*` miroir.
- UI : Tailwind, palette noir/or (`noir-profond`, `or`, `blanc-creme`), composants maison (`src/components/ui/*`).
- Paiements : `fedapay` déjà en dépendances front ; webhook Vercel existant (sans vérification de signature).
- Décisions structurantes : voir `DECISIONS.md` (Express conservé, module API sur Railway, espace client `/client`, rôle CLIENT, etc.).

## Phase 2 — Migrations et données de départ

- [x] Ajout des modèles Projets aux deux schémas Prisma (additif, tables `@map` au snake_case de la spec §5).
- [x] `prisma db push` additif exécuté sur la nouvelle base Neon (48 tables, données d'origine intactes).
- [x] Séquence `project_reference_seq` + format référence `YOT-<année>-<0001>`.
- [x] Seed : grille de tarifs d'exemple (marquée « à remplacer »), modèles de documents, listes de contrôle — `backend/prisma/seed-projects.ts` (idempotent, id `seed-…`).

## Phase 3 — Permissions, projets, machine à états, journal

- [x] Garde de rôle (`requireRole`) et garde de propriété (404 si ressource d'un autre client).
- [x] CRUD projets, `advance` (transaction + verrou `FOR UPDATE` sur le projet), `force-stage` (ADMIN, motif ≥ 10 car.), retour arrière (ADMIN), timeline.
- [x] Conditions §4 serveur : QUALIFICATION, DISCOVERY, SPEC, DESIGN, QUOTE, DEVELOPMENT, ACCEPTANCE, DELIVERY, MAINTENANCE ; 409 avec liste des conditions manquantes.
- [x] `audit_logs` (append-only) écrit dans la même transaction que l'action.

## Phase 4 — Documents, versions, approbations, PDF

- [x] `documents` : versions (unique project/kind/version), statuts, immuabilité d'APPROVED, SUPERSEDED à l'approbation de la version suivante.
- [x] Approbations append-only avec hash SHA-256 + IP.
- [x] Partage au client (`shared_at`) et décision client (APPROVE/REJECT + commentaire).
- [x] PDF serveur (pdfkit, sans navigateur) : logo, référence, version, date, pagination. Mermaid rendu en image non possible sur Railway → diagrammes en annexe code (décision `DECISIONS.md`).

## Phase 5 — Formulaire public et écrans admin

- [x] `/demarrer` : formulaire « Démarrer un projet » (piège antispam `website`, consentement horodaté, limite 5/h/IP).
- [x] `/manager/projects` : tableau de bord (par étape, bloqués, paiements en attente), liste filtrable, vue Kanban lecture seule.
- [x] `/manager/projects/[id]` : frise, conditions manquantes, bouton Avancer, onglets Résumé/Documents/Devis/Tâches/Recette/Messages/Journal.
- [x] Éditeur Markdown (aperçu + historique versions) `/manager/projects/[id]/documents/[documentId]`.
- [x] `/manager/price-items` : grille de tarifs.

## Phase 6 — IA

- [x] `ai_runs` + POST `/api/projects/:id/ai/:kind` (retour `runId`, exécution en tâche de fond dans le process, reprise au redémarrage), GET `/api/ai-runs/:id`.
- [x] SDK Anthropic officiel, sortie structurée par tool-use + validation Zod, une relance puis FAILED.
- [x] Plafond mensuel `AI_MONTHLY_TOKEN_LIMIT` (429 au-delà), invite système commune, données sans contact client.
- [x] Contenu client traité comme donnée (`<donnees>`, jamais instruction).

## Phase 7 — Devis, contrat, paiements

- [x] Grille de tarifs, devis (total serveur), échéancier 40/30/30 (arrondi sur dernière ligne), statuts.
- [x] Contrat généré depuis un modèle Markdown à variables.
- [x] FedaPay : création transaction + `webhook_events` (unique provider/event_id, dédoublonnage), vérification signature HMAC sur corps brut, confirmation par appel API avant PAID, retour navigateur non source de vérité. Sandbox par défaut.
- [x] Paiement manuel (ADMIN : espèces/virement + justificatif).

## Phase 8 — Tâches, recette, livraison, maintenance

- [x] CRUD tâches, cas de test, anomalies (BLOCKING bloque ACCEPTANCE), checklist de remise.
- [x] Clôture maintenance (ADMIN) et clôture projet COMPLETED.

## Phase 9 — Espace client

- [x] `/client` : invitation e-mail à usage unique 72 h, mot de passe, session dédiée.
- [x] Mes projets, fiche projet (avancement, documents à approuver, devis, paiement, messages).

## Phase 10 — Notifications et n8n

- [x] `outbox_events` écrit dans la même transaction, flush vers `N8N_WEBHOOK_URL` signé HMAC, 5 essais délai croissant, fonctionne sans n8n.
- [x] Workflow n8n exporté : `docs/n8n/relance-client.json` (relance J+2 / J+5).

## Phase 11 — Tests, sécurité, documentation

- [x] Tests unitaires 17/17 machine à états / échéancier / dédoublonage webhook (`backend/src/__tests__`, vitest).
- [x] E2E scripté `backend/scripts/e2e-projects.ts` : **33/33 vérifications** — parcours complet vitrine (demande publique → MAINTENANCE), isolation cross-client, immuabilité APPROVED, advance simultané (1 seule avancée), webhook signature + dédoublonnage, IA et FedaPay simulés, données de test supprimées après passage.
- [x] Rate limit connexion/invitation/formulaire ; CORS restreints ; secrets hors code ; `.env.example` à jour.
- [x] `docs/RUNBOOK.md`.

## Phase 12 — Rapport final

- Voir réponse finale de session (résumé, secrets à renseigner, commandes de déploiement).
