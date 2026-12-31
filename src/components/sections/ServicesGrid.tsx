"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { useContent } from "@/lib/use-content";
import { fadeInUp, viewportOnce } from "@/lib/animations";
import type { Service } from "@/data/services";

/**
 * Section Services — style « Se7en » : liste numérotée (01→08) à hiérarchie
 * visuelle forte, révélation au survol. Même source de données qu'avant
 * (API /manager/services-content + fallback statique) — contenu inchangé.
 */
function loadStaticServices() {
  return import("@/data/services").then((m) => m.services);
}

export function ServicesGrid() {
  const { data: services, usingFallback } = useContent<Service[]>("/api/leads/services", loadStaticServices);

  if (!services || services.length === 0) {
    return (
      <section id="services" className="relative py-24 md:py-32 bg-noir-profond" aria-labelledby="services-title">
        <div className="container-x relative">
          <SectionHeader
            tag="Nos services"
            title="Huit pôles. Un seul interlocuteur."
            description="Chargement des services en cours…"
          />
        </div>
      </section>
    );
  }

  return (
    <section id="services" className="relative bg-noir-profond py-24 md:py-32" aria-labelledby="services-title">
      <div className="absolute inset-0 bg-grain opacity-50 pointer-events-none" />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 50% 40% at 85% 15%, rgba(245, 183, 0, 0.05) 0%, transparent 60%)",
        }}
      />

      <div className="container-x relative">
        <SectionHeader
          tag="Nos services"
          title="Huit pôles. Un seul interlocuteur."
          description="Des besoins numériques du quotidien aux systèmes sur mesure. Chaque pôle correspond à un problème réel, avec une disponibilité et un mode de commande clairement indiqués."
        />

        {usingFallback && (
          <div className="mt-4 mb-8 rounded-lg border border-warning/30 bg-warning/5 px-4 py-2 text-center font-sans text-[10px] uppercase tracking-widest text-warning">
            Affichage des données par défaut — le manager peut éditer ce contenu
          </div>
        )}

        {/* Liste numérotée Se7en */}
        <motion.div
          variants={fadeInUp}
          initial="hidden"
          whileInView="visible"
          viewport={viewportOnce}
          className="mt-16 border-t border-gris-dark/30"
        >
          {services.map((service, idx) => (
            <Link
              key={service.slug}
              href={`/services/${service.slug}`}
              className="group relative grid grid-cols-[auto_1fr] items-center gap-5 border-b border-gris-dark/30 py-7 transition-colors duration-300 hover:bg-or/[0.045] md:grid-cols-[72px_1fr_auto] md:gap-8 md:py-9"
              aria-label={service.title}
            >
              {/* Numéro */}
              <span className="pl-1 font-mono text-sm text-gris transition-colors duration-300 group-hover:text-or md:pl-2 md:text-base">
                {service.number || String(idx + 1).padStart(2, "0")}
              </span>

              {/* Titre + accroche */}
              <span className="block">
                <span className="block font-serif text-2xl font-bold text-blanc-creme transition-colors duration-300 group-hover:text-or md:text-4xl">
                  {service.title}
                </span>
                <span className="mt-2 hidden max-w-2xl font-sans text-sm text-gris-light md:block">
                  {service.tagline}
                </span>
              </span>

              {/* Disponibilité + flèche */}
              <span className="flex items-center gap-4 pr-1 md:pr-2">
                <span className="hidden rounded-full border border-gris-dark/50 px-3 py-1 font-sans text-[10px] font-bold uppercase tracking-widest text-gris-light lg:block">
                  {service.availabilityLabel}
                </span>
                <span className="rounded-full border border-or/40 p-2.5 text-or transition-all duration-300 group-hover:bg-or group-hover:text-noir-profond">
                  <ArrowUpRight className="h-5 w-5 transition-transform duration-300 group-hover:rotate-45" aria-hidden />
                </span>
              </span>

              {/* Lueur or au survol */}
              <span
                className="pointer-events-none absolute inset-y-0 right-0 w-1/3 bg-gradient-to-l from-or/[0.06] to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                aria-hidden
              />
            </Link>
          ))}
        </motion.div>

        <motion.div
          variants={fadeInUp}
          initial="hidden"
          whileInView="visible"
          viewport={viewportOnce}
          className="mt-12 flex justify-center"
        >
          <Link
            href="/services"
            className="group inline-flex items-center gap-2 font-sans text-xs font-bold uppercase tracking-widest text-or link-underline"
          >
            Voir le détail de chaque pôle
            <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden />
          </Link>
        </motion.div>
      </div>
    </section>
  );
}
