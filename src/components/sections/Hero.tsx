"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, Sparkles } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { whatsappLink } from "@/lib/utils";
import { useContent } from "@/lib/use-content";
import { useSettings } from "@/components/SettingsProvider";

/**
 * Hero YEHI OR Tech — style « Se7en » (Yscale Studio) :
 * composition typographique XXL alignée à gauche sur fond noir profond,
 * halos or, grain, sans photo. Textes inchangés — éditables depuis
 * /manager/page-content (mêmes clés PageContent qu'avant).
 */

const DEFAULTS: Record<string, string> = {
  hero_badge: "Agence digitale augmentée par l'IA · Parakou, Bénin",
  hero_title_line1: "Ta présence numérique",
  hero_title_line2: "mérite mieux qu'un",
  hero_title_line3: "site vitrine",
  hero_title_line3_highlight: "oublié",
  hero_subtitle: "Sites web, applications, agents IA, automatisation et crédibilité en ligne.",
  hero_subtitle_bold: "Huit métiers, un seul interlocuteur",
  hero_subtitle_end: "un devis clair avant de commencer.",
  hero_cta_primary: "Demander un devis",
  hero_cta_primary_href: "/demarrer",
  hero_cta_secondary: "Voir nos services",
  hero_cta_secondary_href: "/services",
  hero_cta_whatsapp: "Écrire sur WhatsApp",
  hero_image: "https://images.unsplash.com/photo-1460925895977-253fabe57ce8?auto=format&fit=crop&w=1920&q=85",
};

function loadStaticFallback(): Promise<Record<string, string>> {
  return Promise.resolve(DEFAULTS);
}

export function Hero() {
  const { settings } = useSettings();
  const { data } = useContent<Record<string, string>>(
    "/api/leads/page-content?page=home",
    loadStaticFallback
  );

  const content: Record<string, string> = {
    ...DEFAULTS,
    ...(data || {}),
  };

  const statsValue = 8;
  const statsSuffix = "+";
  const stat48 = 48;

  return (
    <section
      id="hero"
      className="relative flex min-h-screen items-center overflow-hidden bg-noir-profond pt-28 pb-10 text-blanc-creme"
    >
      {/* Fond typographique Se7en : halos or + grille fine + grain — plus de photo */}
      <div className="absolute inset-0 z-0" aria-hidden>
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 60% 45% at 18% 30%, rgba(245, 183, 0, 0.10) 0%, transparent 60%), radial-gradient(ellipse 55% 50% at 88% 78%, rgba(200, 160, 75, 0.07) 0%, transparent 60%)",
          }}
        />
        {/* Lignes de grille verticales très subtiles */}
        <div
          className="absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(245,183,0,0.045) 1px, transparent 1px)",
            backgroundSize: "clamp(80px, 12vw, 220px) 100%",
          }}
        />
        <div className="absolute -left-52 top-16 h-[480px] w-[480px] animate-float rounded-full bg-or/10 blur-[140px]" />
        <div
          className="absolute -right-40 bottom-0 h-[560px] w-[560px] animate-float rounded-full bg-or/8 blur-[160px]"
          style={{ animationDelay: "2.4s" }}
        />
        <div className="absolute inset-0 bg-grain opacity-60" />
        {/* Mot géant en filigrane — pure décoration */}
        <span
          className="pointer-events-none absolute -bottom-8 left-0 select-none whitespace-nowrap font-serif font-black leading-none text-transparent"
          style={{
            fontSize: "clamp(9rem, 24vw, 24rem)",
            WebkitTextStroke: "1px rgba(245, 183, 0, 0.07)",
          }}
        >
          YEHI OR
        </span>
      </div>

      {/* Contenu — composition alignée à gauche */}
      <div className="container-x relative z-10 w-full">
        <div className="grid grid-cols-1 items-end gap-12 lg:grid-cols-[1.5fr_1fr]">
          {/* Colonne principale */}
          <div>
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="mb-8 inline-flex items-center gap-2 rounded-full border border-or/40 bg-or/15 px-4 py-1.5 font-sans text-xs font-bold uppercase tracking-wider text-or"
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-or opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-or" />
              </span>
              <Sparkles className="h-4 w-4 shrink-0 text-or" />
              {content.hero_badge}
            </motion.div>

            {/* Titre XXL — 3 lignes, highlight animé conservé */}
            <h1
              className="font-serif font-black tracking-[-0.03em] leading-[0.95] text-blanc-creme"
              style={{ fontSize: "clamp(2.9rem, 7.5vw, 6.8rem)" }}
            >
              <motion.span
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.15 }}
                className="block"
              >
                {content.hero_title_line1}
              </motion.span>
              <motion.span
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.3 }}
                className="block mt-1 text-gris-light"
              >
                {content.hero_title_line2}
              </motion.span>
              <motion.span
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.45 }}
                className="block mt-1"
              >
                {content.hero_title_line3}{" "}
                <span className="relative inline-block text-or">
                  {content.hero_title_line3_highlight}
                  <motion.span
                    animate={{
                      scaleX: [0, 1, 1, 0],
                      transformOrigin: ["0% 50%", "0% 50%", "100% 50%", "100% 50%"],
                    }}
                    transition={{
                      duration: 3,
                      repeat: Infinity,
                      times: [0, 0.15, 0.85, 1],
                      ease: "easeInOut",
                    }}
                    className="absolute bottom-0 left-0 h-[3px] w-full rounded-full bg-or sm:h-[5px] sm:bottom-1"
                  />
                </span>
                .
              </motion.span>
            </h1>

            {/* Sous-titre */}
            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.6 }}
              className="mt-8 max-w-xl font-sans text-base leading-relaxed text-gris-light sm:text-lg"
            >
              {content.hero_subtitle}{" "}
              <span className="font-bold text-blanc-creme">{content.hero_subtitle_bold}</span>,{" "}
              {content.hero_subtitle_end}
            </motion.p>

            {/* CTAs */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.75 }}
              className="mt-10 flex flex-col items-start gap-4 sm:flex-row sm:items-center"
            >
              <motion.div
                whileHover={{ scale: 1.05, boxShadow: "0px 10px 25px rgba(245, 183, 0, 0.45)" }}
                whileTap={{ scale: 0.98 }}
              >
                <Link href={content.hero_cta_primary_href || "/demarrer"} className="btn-primary btn-shimmer">
                  {content.hero_cta_primary}
                  <ArrowRight className="h-5 w-5 shrink-0" />
                </Link>
              </motion.div>
              <Link
                href={content.hero_cta_secondary_href || "/services"}
                className="rounded-full border border-or/40 px-7 py-3.5 font-sans text-sm font-bold text-blanc-creme transition-all duration-300 hover:bg-or/10 hover:text-or"
              >
                {content.hero_cta_secondary}
              </Link>
              <a
                href={whatsappLink(undefined, undefined, settings.whatsappNumber)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-whatsapp btn-shimmer"
              >
                <WhatsAppIcon className="h-4 w-4" />
                {content.hero_cta_whatsapp}
              </a>
            </motion.div>
          </div>

          {/* Colonne stats — même contenu, traitement vertical Se7en */}
          <motion.div
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.8, delay: 0.9 }}
            className="flex gap-10 border-l border-or/25 pl-10 lg:justify-end"
          >
            <div>
              <span className="block font-serif text-6xl font-black text-or lg:text-7xl">
                {statsValue}
                {statsSuffix}
              </span>
              <span className="mt-2 block max-w-[10rem] font-sans text-[11px] font-bold uppercase tracking-widest text-gris-light">
                services numériques couverts
              </span>
            </div>
            <div>
              <span className="block font-serif text-6xl font-black text-blanc-creme lg:text-7xl">
                {stat48}
                <span className="text-or">h</span>
              </span>
              <span className="mt-2 block max-w-[10rem] font-sans text-[11px] font-bold uppercase tracking-widest text-gris-light">
                délai de réponse garanti
              </span>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
