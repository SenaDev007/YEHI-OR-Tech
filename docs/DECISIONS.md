# DECISIONS — Module Projets

Journal des choix d'implémentation (spec v2.0 §0.5). Un doute = option la plus simple + note ici.

1. **Framework backend : Express conservé (pas de NestJS).** La spec §6 décrit « API NestJS » mais le dépôt expose un backend Express déployé sur Railway. §0.2 impose de réutiliser l'existant. La structure en modules (routers par domaine) et les DTO validés Zod reproduisent l'esprit de la spec.

2. **Localisation de l'API du module : Railway (`backend.yehiortech.com/api/*`).** Le front (Vercel) appelle le backend via `NEXT_PUBLIC_API_URL` pour les nouveaux endpoints projets. Les routes Vercel existantes ne bougent pas. CORS backend élargi à `admin.yehiortech.com` et aperçus Vercel listés. Le formulaire public `/api/public/requests` existe des deux côtés : le front utilise sa route same-origin (fiabilité, pas de dépendance Railway pour le site vitrine), le backend expose le même contrat.

3. **Espace client dans la même app sous `/client`.** Rôle `CLIENT` ajouté aux rôles existants (String validés côté app — convention du dépôt). Sessions : cookie `yehi_client_session` distinct du cookie manager ; le middleware Next protège `/client` (publique : `/client/login`, `/client/invitation`). Un CLIENT ne voit que les projets liés à son `customer.userId`.

4. **Tables `@map` au snake_case de la spec §5** (`projects`, `documents`, `quotes`, `payments`, …) ; modèles Prisma CamelCase avec préfixe pour éviter les collisions avec l'existant : `ProjectDocument` (table `documents`), `ProjectPayment` (table `payments` — le modèle `Payment` existant est lié aux ventes), `ProjectTask` (table `tasks`), `ProjectComment` (table `comments`), `ProjectIssue` (table `issues`), `ProjectQuote` (table `quotes`). Le client d'un projet est la table `Customer` existante, enrichie de `userId` (compte portail) — §5 « adapte aux tables users et clients existants ».

5. **Statuts/énumérations en String validés côté app** (convention du dépôt : enums Prisma évités pour compat SQLite historique). Zod vise la correspondance stricte.

6. **Référence projet `YOT-<année>-<numéro>`** : séquence Postgres `project_reference_seq` (créée idempotemment par le seed), numéro alloué dans la transaction de création avec `SELECT nextval`, format pad 4. Le schéma Prisma garde `reference String @unique` (valeur fournie par l'app).

7. **Machine à états** : implémentée dans `backend/src/lib/workflow.ts` (fonctions pures testées + transaction avec `SELECT … FOR UPDATE` sur le projet). `advance` enfile `stage.changed` dans `outbox_events` dans la même transaction. Retour arrière ADMIN : l'étape cible repasse IN_PROGRESS, ses documents/approbations restent intacts.

8. **Immuable APPROVED** : toute correction passe par `/documents/:id/new-version` (version+1, DRAFT). L'ancienne version passe SUPERSEDED à l'approbation de la nouvelle (même transaction). `PATCH` refusé (409) sur APPROVED/SHARED.

9. **IA : exécution dans le process API, sans dépendance externe de file.** La spec prévoit la file existante ; le dépôt n'en a pas. `ai_runs` sert de file durable : POST crée le run (PENDING) puis lance la génération détachée ; au redémarrage, un sweep reprend les PENDING. Le client interroge `GET /api/ai-runs/:id`. Plafond mensuel : somme `input_tokens + output_tokens` du mois calendaire (fuseau Africa/Porto-Novo), 429 si dépassé.

10. **PDF : `pdfkit` (pur JS, sans navigateur).** Puppeteer/Chromium sur Railway = image lourde ; les diagrammes Mermaid sont rendus en annexe bloc de code, les maquettes liées par URL. PDF = markdown nettoyé (titres, listes, code) + logo texte YEHI OR Tech, référence/version/date, pagination.

11. **FedaPay** : SDK officiel `fedapay` déjà en dépendances (front) — réutilisé côté backend. Signature webhook vérifiée HMAC SHA-256 sur corps brut (`x-fedapay-signature`, format `t=…,s=…`). Événement enregistré avant traitement (`webhook_events` unique provider/event_id). Statut confirmé par `GET /v1/transaction/{id}` avant PAID. Sandbox par défaut (`FEDAPAY_ENV`).

12. **Rate limiting en mémoire** (Map par IP : login 10/15min, invitation 10/h, formulaire public 5/h). Sur serverless multi-instances la limite est par instance ; jugé suffisant, à déplacer vers un stockage partagé si besoin.

13. **Vérification de signature du webhook FedaPay existant** : le route Vercel historique ne vérifiait pas la signature — l'implémentation nouvelle (backend) est la source de vérité ; le route Vercel reste pour compat et reçoit le même durcissement.

14. **Fuseau/monnaie** : Africa/Porto-Novo (UTC+1, pas d'heure d'été), XOF entiers (Float en base comme l'existant, Zod `int().positive()` à l'entrée).

15. **Tests** : vitest ajouté en devDep backend pour les unitaires (machine à états, échéancier, dédoublonage webhook). E2E scripté avec `tsx` contre la base Neon de test + nettoyage ; IA et FedaPay simulés par stubs.

16. **PG17→PG18** : la destination affiche des contraintes `*_not_null` (contype `n`) — représentation native PG18 des NOT NULL, aucune action.

17. **Dérive schéma préexistante** (défauts `gen_random_uuid()`, timestamp sans précision, noms FK/index saas_tenants) : consolidée lors du push additif du module (Prisma `db push` aligne ces détails cosmétiques) — aucune perte de données, vérifiée par recomptage après push.

18. **Redesign landing « Se7en » (Yscale Studio) — design seul, contenu inchangé** : composition typographique XXL alignée à gauche, fond noir typographique (photo du hero retirée), halos or + grain + grille fine + filigrane « YEHI OR », bandeau défilant (marquee) des 8 pôles, services en liste numérotée 01→08 avec révélation au survol, portfolio en grille études de cas (1 carte pleine largeur), CTA final géant sur noir, stats en chiffres XXL. **L'accent or de la marque est conservé** (identité « YEHI OR », logo, manager, portail client) au lieu du rouge du template — la palette est centralisée dans `tailwind.config.ts` si bascule souhaitée. Tous les textes restent pilotés par la base (mêmes clés PageContent/API).
