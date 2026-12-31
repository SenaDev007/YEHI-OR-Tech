"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { whatsappLink } from "@/lib/utils";
import { fadeInUp, viewportOnce } from "@/lib/animations";
import { useSettings } from "@/components/SettingsProvider";

/**
 * CTA final — style « Se7en » : fond noir profond, titre géant, halos or
 * massifs. Contenu inchangé (mêmes textes, mêmes liens, WhatsApp lu en DB).
 */
export function CTASection() {
  const { settings } = useSettings();

  return (
    <section
      id="cta-final"
      className="relative overflow-hidden bg-noir-profond py-28 md:py-40 text-blanc-creme"
      aria-labelledby="cta-title"
    >
      {/* Halos or massifs + grain */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 55% 60% at 50% 110%, rgba(245, 183, 0, 0.14) 0%, transparent 65%)",
          }}
        />
        <div className="absolute left-1/2 top-0 h-[420px] w-[720px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-or/8 blur-[150px]" />
        <div className="absolute inset-0 bg-grain opacity-50" />
      </div>

      <div className="container-x relative">
        <motion.div
          variants={fadeInUp}
          initial="hidden"
          whileInView="visible"
          viewport={viewportOnce}
          className="mx-auto max-w-4xl text-center"
        >
          {/* Surligneur or au-dessus du titre */}
          <span className="mb-6 inline-block h-[3px] w-16 rounded-full bg-or" aria-hidden />
          <h2
            id="cta-title"
            className="font-serif font-black tracking-[-0.02em] text-blanc-creme text-balance"
            style={{ fontSize: "clamp(2.6rem, 5.6vw, 5.2rem)", lineHeight: 1.04 }}
          >
            Ton idée mérite d&apos;être construite, pas juste discutée.
          </h2>
          <p className="mx-auto mt-8 max-w-2xl text-lg text-gris-light text-pretty">
            Décris ton projet ou ton besoin. Tu reçois une solution adaptée, un délai
            réaliste et un prix clair, sans engagement de ta part.
          </p>

          <div className="mt-12 flex flex-col gap-4 sm:flex-row sm:justify-center">
            <motion.div
              whileHover={{ scale: 1.05, boxShadow: "0px 10px 25px rgba(245, 183, 0, 0.45)" }}
              whileTap={{ scale: 0.98 }}
            >
              <Link href="/demarrer" className="btn-primary btn-shimmer">
                Démarrer un projet
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </motion.div>
            <a
              href={whatsappLink(undefined, undefined, settings.whatsappNumber)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-whatsapp btn-shimmer"
            >
              <WhatsAppIcon className="h-4 w-4" />
              Discuter sur WhatsApp
            </a>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
