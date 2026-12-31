/**
 * Modèles Markdown à variables (sans IA — spec §8).
 * Variables : {{reference}} {{title}} {{clientName}} {{clientCompany}} {{date}}
 *             {{total}} {{totalFormatted}} {{scheduleTable}} {{scopeSpec}} {{projectType}}
 */

export const CONTRACT_TEMPLATE = `# Contrat de prestation — {{title}}

**Référence projet :** {{reference}}
**Client :** {{clientName}}{{clientCompany}}
**Type de projet :** {{projectType}}
**Date :** {{date}}

## 1. Objet

Le présent contrat encadre la conception et la réalisation du projet cité ci-dessus par YEHI OR Tech pour le client.

## 2. Périmètre

Le périmètre fonctionnel est défini par le cahier des charges **version {{specVersion}}** validé par le client, annexé au présent contrat. Toute évolution hors périmètre fait l'objet d'un avenant et d'un devis complémentaire.

{{scopeSpec}}

## 3. Prix et échéancier

**Montant total :** {{totalFormatted}} (XOF)

{{scheduleTable}}

## 4. Délais

Les délais courent à compter de la réception du premier paiement et des contenus client. Toute dépendance extérieure non fournie décale d'autant les jalons.

## 5. Propriété intellectuelle et des données

Le code et les données du livrable deviennent la propriété du client après paiement intégral. YEHI OR Tech conserve le droit d'exposer le projet dans son portfolio sauf demande écrite contraire. Les outils tiers (hébergement, API, licences) restent soumis à leurs conditions.

## 6. Support et garantie

Une garantie de correction des anomalies d'implémentation s'applique pendant **30 jours** après la mise en ligne. Le support au-delà et les évolutions sont couverts par la maintenance mensuelle.

## 7. Résiliation

En cas de résiliation en cours de projet, les sommes correspondant aux travaux réalisés restent dues. Les éléments payés sont remis au client.

## 8. Acceptation

| | |
|---|---|
| Accepté par | {{clientName}} |
| Date | {{date}} |
| Empreinte du contenu | {{contentHash}} |
`;

export const ACCEPTANCE_REPORT_TEMPLATE = `# Procès-verbal de recette — {{title}}

**Référence :** {{reference}}
**Date :** {{date}}

Ce procès-verbal couvre la recette fonctionnelle du projet. Le client déclare avoir testé les fonctionnalités listées au cahier des charges (version {{specVersion}}).

## Anomalies

{{issuesTable}}

## Verdict

- [ ] Recette sans réserve
- [ ] Recette avec réserves mineures
- [ ] Recette refusée

## Signatures

| | |
|---|---|
| Pour le client | {{clientName}} |
| Empreinte du contenu | {{contentHash}} |
`;

export const HANDOVER_TEMPLATE = `# Liste de remise — {{title}}

**Référence :** {{reference}}
**Date :** {{date}}

## Éléments remis

- [ ] Code source (dépôt)
- [ ] Accès hébergement et domaine
- [ ] Accès administration
- [ ] Comptes services tiers (e-mail, analytics, paiement)
- [ ] Documentation d'exploitation
- [ ] Sauvegardes initiales

## Formation

- [ ] Session de prise en main effectuée
- [ ] Supports remis

## Observations

{{notes}}
`;

export function renderTemplate(tpl: string, vars: Record<string, string | number | null | undefined>): string {
  let out = tpl;
  for (const [key, value] of Object.entries(vars)) {
    out = out.replaceAll(`{{${key}}}`, value == null ? "—" : String(value));
  }
  return out;
}

export function formatXOF(amount: number): string {
  return new Intl.NumberFormat("fr-FR").format(amount) + " FCFA";
}
