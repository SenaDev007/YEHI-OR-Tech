"use client";

import { useContent } from "@/lib/use-content";
import { Sparkles } from "lucide-react";
import type { Service } from "@/data/services";

/**
 * Bandeau défilant façon « Se7en » — les 8 pôles défilent entre hero et stats.
 * Même source de données que la section services (API + fallback statique) :
 * aucun contenu nouveau, uniquement un traitement visuel.
 */
function loadStaticServices() {
  return import("@/data/services").then((m) => m.services);
}

export function MarqueeStrip() {
  const { data: services } = useContent<Service[]>("/api/leads/services", loadStaticServices);
  const items = services ?? [];

  if (items.length === 0) return null;

  // 3 répétitions pour une boucle seamless avec animate-marquee-left (-33.33%)
  const loop = [...items, ...items, ...items];

  return (
    <div
      className="relative overflow-hidden border-y border-or/20 bg-noir-2 py-5"
      aria-hidden
    >
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-24 bg-gradient-to-r from-noir-2 to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-gradient-to-l from-noir-2 to-transparent" />
      <div className="flex w-max animate-marquee-left items-center gap-10 pr-10">
        {loop.map((s, i) => (
          <span
            key={s.slug + "-" + i}
            className="flex items-center gap-10 whitespace-nowrap font-sans text-sm font-bold uppercase tracking-[0.3em] text-gris-light"
          >
            {s.title}
            <Sparkles className="h-4 w-4 shrink-0 text-or" aria-hidden />
          </span>
        ))}
      </div>
    </div>
  );
}
