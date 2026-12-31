import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck, Eye, Lock, Trash2, Mail, Server } from "lucide-react";
import { getSettings } from "@/lib/settings-server";

export const metadata: Metadata = {
  title: "Politique de confidentialité",
  description:
    "Comment YEHI OR Tech collecte, utilise et protège tes données personnelles — conformité APDP (Bénin).",
  alternates: { canonical: "https://yehiortech.com/confidentialite" },
};

export default async function ConfidentialitePage() {
  const settings = await getSettings();

  return (
    <>
      {/* Hero */}
      <section className="bg-noir-profond pt-32 pb-16">
        <div className="container-x">
          <span className="section-tag">Confidentialité</span>
          <h1 className="mt-3 font-serif text-4xl font-bold text-blanc-creme">
            Politique de confidentialité
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-gris-light">
            Nous traitons tes données avec le même soin que nous mettons à
            construire tes projets. Cette page explique ce que nous collectons,
            pourquoi, et comment exercer tes droits — conformément à la loi
            n° 2017-20 portant protection des données à caractère personnel au
            Bénin et à l&apos;APDP.
          </p>
          <p className="mt-2 text-xs text-gris">
            Dernière mise à jour : {dateMiseAJour}
          </p>
        </div>
      </section>

      <section className="py-16">
        <div className="container-x grid grid-cols-1 gap-10 lg:grid-cols-[1.6fr_1fr]">
          {/* Colonne principale */}
          <div className="space-y-10">
            <Block
              icon={<Eye className="h-5 w-5 text-or" />}
              title="1. Données que nous collectons"
            >
              <ul className="list-disc space-y-2 pl-5">
                <li>
                  <strong>Formulaire « Démarrer un projet »</strong> : nom,
                  entreprise (facultatif), e-mail, téléphone/WhatsApp, type de
                  projet, description du besoin, budget et délai indicatifs,
                  consentement horodaté.
                </li>
                <li>
                  <strong>Espace client</strong> : nom, e-mail, mot de passe
                  (chiffré — nous ne pouvons pas le lire), messages échangés,
                  documents et décisions d&apos;approbation.
                </li>
                <li>
                  <strong>Paiements</strong> : montant, référence de
                  transaction et statut via notre prestataire FedaPay. Nous ne
                  stockons jamais tes coordonnées bancaires complètes.
                </li>
                <li>
                  <strong>Journaux techniques</strong> : adresse IP et horodatage
                  à des fins de sécurité et de preuve (limites de débit, audit
                  des actions sensibles). Aucune donnée sensible n&apos;est
                  inscrite dans les journaux.
                </li>
              </ul>
            </Block>

            <Block
              icon={<ShieldCheck className="h-5 w-5 text-or" />}
              title="2. Pourquoi nous les utilisons"
            >
              <ul className="list-disc space-y-2 pl-5">
                <li>Répondre à ta demande et qualifier ton projet (base légale : ton consentement, horodaté à l&apos;envoi du formulaire) ;</li>
                <li>Exécuter le contrat de prestation : suivi des étapes, documents, devis, paiements (base légale : exécution du contrat) ;</li>
                <li>Assurer la sécurité de la plateforme et respecter nos obligations légales et comptables (base légale : intérêt légitime / obligation légale).</li>
              </ul>
              <p className="mt-3">
                Nous n&apos;utilisons pas tes données pour entraîner des
                modèles d&apos;IA. Les documents rédigés avec l&apos;IA le sont
                à partir des informations de ton projet, sans tes coordonnées
                (e-mail et téléphone en sont exclus automatiquement).
              </p>
            </Block>

            <Block
              icon={<Server className="h-5 w-5 text-or" />}
              title="3. Avec qui elles sont partagées"
            >
              <p>
                Tes données restent chez nous, sauf prestataires techniques
                strictement nécessaires, liés par des engagements de
                confidentialité :
              </p>
              <ul className="mt-2 list-disc space-y-2 pl-5">
                <li><strong>Hébergement</strong> : Vercel (site), Railway (API), Neon (base de données) ;</li>
                <li><strong>E-mail</strong> : Resend (envois transactionnels) ;</li>
                <li><strong>Paiement</strong> : FedaPay (Mobile Money, carte bancaire) ;</li>
                <li><strong>Notifications internes</strong> : n8n (relances clients), si activé.</li>
              </ul>
              <p className="mt-3">
                Ces prestataires peuvent héberger les données en dehors du
                Bénin (Union européenne, États-Unis) dans des conditions
                garantissant un niveau de protection approprié. Nous ne vendons
                ni ne louons tes données à des tiers.
              </p>
            </Block>

            <Block
              icon={<Lock className="h-5 w-5 text-or" />}
              title="4. Combien de temps nous les conservons"
            >
              <ul className="list-disc space-y-2 pl-5">
                <li><strong>Demandes de projet non converties</strong> : 24 mois maximum après notre dernier échange ;</li>
                <li><strong>Projets clients</strong> : durée du contrat, puis archivage conformément aux délais légaux (documents commerciaux et comptables) ;</li>
                <li><strong>Comptes portail client</strong> : tant que le compte est actif, suppression sur demande ;</li>
                <li><strong>Journaux de sécurité</strong> : 12 mois maximum.</li>
              </ul>
            </Block>

            <Block
              icon={<Trash2 className="h-5 w-5 text-or" />}
              title="5. Tes droits et comment les exercer"
            >
              <p>
                Tu disposes des droits d&apos;accès, de rectification, de
                suppression, d&apos;opposition et de limitation du traitement.
                Pour exercer un droit ou demander l&apos;export de tes données :
              </p>
              <p className="mt-3 flex items-center gap-2">
                <Mail className="h-4 w-4 text-or" />
                <a href={`mailto:${settings.contactEmail}`} className="link-underline text-or">
                  {settings.contactEmail}
                </a>
                <span className="text-gris-light">— réponse sous 30 jours.</span>
              </p>
              <p className="mt-3">
                Si tu estimes, après nous avoir contactés, que tes droits ne
                sont pas respectés, tu peux saisir l&apos;autorité de
                protection : l&apos;{" "}
                <strong>APDP — Autorité de Protection des Données Personnelles</strong>{" "}
                (Cotonou, Bénin).
              </p>
            </Block>

            <Block
              icon={<ShieldCheck className="h-5 w-5 text-or" />}
              title="6. Comment nous protégeons tes données"
            >
              <ul className="list-disc space-y-2 pl-5">
                <li>Chiffrement des échanges (HTTPS/TLS) sur tout le site et l&apos;API ;</li>
                <li>Mots de passe chiffrés (bcrypt) et sessions par jetons signés ;</li>
                <li>Accès aux données limités aux membres de l&apos;équipe concernés, par rôle ;</li>
                <li>Journal d&apos;audit des actions sensibles (approbations, paiements, forçages d&apos;étapes) ;</li>
                <li>Authentification des webhooks par signature HMAC.</li>
              </ul>
            </Block>

            <Block
              icon={<Eye className="h-5 w-5 text-or" />}
              title="7. Cookies"
            >
              <p>
                Nous utilisons uniquement des cookies <strong>strictement
                nécessaires</strong> : un cookie de session pour l&apos;espace
                de gestion et un cookie de session pour l&apos;espace client
                (aucun cookie publicitaire ni traceur tiers). Tu peux les
                supprimer à tout moment via ton navigateur — tu seras alors
                simplement déconnecté.
              </p>
            </Block>
          </div>

          {/* Colonne latérale */}
          <aside className="space-y-4 lg:sticky lg:top-28 lg:self-start">
            <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-5">
              <h2 className="font-serif text-lg font-bold text-blanc-creme">
                Résumé en 30 secondes
              </h2>
              <ul className="mt-3 space-y-2 text-sm text-gris-light">
                <li>• Nous collectons le minimum pour traiter ta demande.</li>
                <li>• Ton consentement est horodaté quand tu envoies le formulaire.</li>
                <li>• Tes coordonnées ne sont jamais envoyées aux outils d&apos;IA.</li>
                <li>• Aucune revente de données, aucun traceur publicitaire.</li>
                <li>• Suppression sur simple demande, sous 30 jours.</li>
              </ul>
            </div>
            <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-5">
              <h2 className="font-serif text-lg font-bold text-blanc-creme">
                Une question ?
              </h2>
              <p className="mt-2 text-sm text-gris-light">
                Écris-nous à{" "}
                <a href={`mailto:${settings.contactEmail}`} className="link-underline text-or">
                  {settings.contactEmail}
                </a>{" "}
                ou via la{" "}
                <Link href="/contact" className="link-underline text-or">
                  page contact
                </Link>
                .
              </p>
            </div>
            <div className="rounded-2xl border border-or/30 bg-or/5 p-5">
              <p className="text-sm text-gris-light">
                Prêt à démarrer ?{" "}
                <Link href="/demarrer" className="font-semibold text-or hover:underline">
                  Démarrer un projet →
                </Link>
              </p>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}

function Block({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-gris-dark/30 bg-noir-2 p-6">
      <h2 className="flex items-center gap-3 font-serif text-xl font-bold text-blanc-creme">
        <span className="rounded-lg bg-or/10 p-2">{icon}</span>
        {title}
      </h2>
      <div className="mt-4 text-sm leading-relaxed text-gris-light">{children}</div>
    </div>
  );
}
