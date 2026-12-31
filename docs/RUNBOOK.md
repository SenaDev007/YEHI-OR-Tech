# RUNBOOK — YEHI OR Tech (module Projets)

## 1. Secrets à renseigner (Railway — backend, et Vercel si applicable)

| Variable | Où | Note |
|---|---|---|
| `DATABASE_URL` | Railway + Vercel | **Nouvelle base Neon** : `postgresql://neondb_owner:•••@ep-plain-breeze-bjmui0lk-pooler.c-3.eu-west-2.aws.neon.tech/yehiortech?sslmode=require` |
| `JWT_SECRET` | Railway + Vercel | Existant — inchangé |
| `ANTHROPIC_API_KEY` | Railway | Console Anthropic |
| `ANTHROPIC_MODEL` | Railway | `claude-sonnet-5-6` par défaut |
| `AI_MONTHLY_TOKEN_LIMIT` | Railway | 0 = illimité (sinon somme mensuelle de jetons) |
| `FEDAPAY_SECRET_KEY` | Railway | Clé secrète sandbox d'abord |
| `FEDAPAY_WEBHOOK_SECRET` | Railway | Secret du webhook FedaPay (signature HMAC) |
| `FEDAPAY_ENV` | Railway | `sandbox` puis `live` |
| `N8N_WEBHOOK_URL` | Railway | URL du webhook n8n (optionnel — sinon outbox en base) |
| `N8N_WEBHOOK_SECRET` | Railway + n8n | Même valeur des deux côtés |
| `APP_PUBLIC_URL` | Railway | `https://yehiortech.com` |
| `EXTRA_CORS_ORIGINS` | Railway | Aperçus Vercel autorisés, séparés par des virgules |

Aucun secret dans les journaux : morgan n'enregistre que méthode/URL/statut.

## 2. Mise en ligne (ordre, spec §15)

1. **Sauvegarde** : `pg_dump` de la base Neon (console Neon → Backup, ou `pg_dump "$DATABASE_URL" > backup.sql`).
2. **Migration** : le schéma est déjà poussé sur la nouvelle base (`prisma db push`). Rejouer si besoin :
   ```bash
   cd backend
   DATABASE_URL="postgresql://…yehiortech…" npx prisma db push
   DATABASE_URL="postgresql://…yehiortech…" npx tsx prisma/seed-projects.ts
   ```
3. **API Railway** : fusionner `feature/projects-module` → Railway redéploie automatiquement (branche main).
4. **Front Vercel** : redeployer après mise à jour de `DATABASE_URL` + `NEXT_PUBLIC_API_URL`.
5. **Webhook FedaPay** : dans la console FedaPay → URL `https://backend.yehiortech.com/api/webhooks/fedapay`, copier le secret dans `FEDAPAY_WEBHOOK_SECRET`.
6. **n8n** : importer `docs/n8n/relance-client.json`, renseigner `N8N_WEBHOOK_SECRET` côté n8n, activer le workflow.

## 3. Vérifications post-déploiement

- `GET https://backend.yehiortech.com/api/health` → 200.
- Connexion manager → écran Projets visible et chargé.
- Formulaire `/demarrer` → lead visible dans `/manager/leads` (statut NOUVELLE).
- Webhook test FedaPay (sandbox) → statut du paiement passe à PAID.

## 4. Retour arrière

- **Code** : Railway → Deployments → redeployer le commit précédent. Vercel : idem.
- **Schéma** : toutes les migrations du module sont additives (aucune colonne supprimée) ; un retour arrière du code reste compatible.
- **Restauration données** : console Neon → restore du backup pitr, ou `psql "$DATABASE_URL" < backup.sql` sur une branche dédiée avant bascule.

## 5. Pannes courantes

| Symptôme | Cause probable | Action |
|---|---|---|
| 502 au démarrage Railway | `DATABASE_URL` invalide / Neon cold start | Vérifier l'URL (pooler, `sslmode=require`) ; le serveur démarre sans attendre la DB |
| 401 sur /api/projects | `JWT_SECRET` différent Railway ↔ Vercel | Aligner les secrets |
| CORS bloqué depuis un aperçu | origine non listée | Ajouter dans `EXTRA_CORS_ORIGINS` |
| IA 429 | plafond mensuel atteint | Augmenter `AI_MONTHLY_TOKEN_LIMIT` ou attendre le mois suivant |
| Paiement ne passe pas PAID | webhook non reçu ou signature invalide | Vérifier l'URL du webhook + secret ; l'événement est dans `webhook_events` |
| Événements n8n non envoyés | `N8N_WEBHOOK_URL` vide | Renseigner l'URL ; les événements restent dans `outbox_events` et repartent au redémarrage |
| Relance client non envoyée | workflow n8n inactif | Activer le workflow ; vérifier la signature HMAC |

## 6. Confidentialité / APDP (Bénin)

- Consentement horodaté collecté sur `/demarrer` (champ `consent` + horodatage dans `audit_logs`).
- Export et anonymisation d'un client : ADMIN via `PATCH`/supression `Customer` (à outiller si besoin).
- **Formalités** : déclarer le traitement des données personnelles auprès de l'**APDP** (Autorité de Protection des Données Personnelles, Bénin) avant exploitation réelle — à faire par le propriétaire.
