"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { CarCard } from "@/components/car-card";
import { CarCardSkeleton } from "@/components/car-skeleton";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { loadTaste, rankForTaste, tasteTier, TIER_BAND } from "@/lib/taste";
import type { Vehicle } from "@/lib/types";

/**
 * Shown once the buyer reaches the end of the cars picked from their answers.
 * Fetches a wider set, drops what is already on screen and ranks the rest by
 * how near it comes to their choices, so the page never dead-ends on an empty
 * "no more cars" line.
 */
export function TasteExtras({ excludeIds, variant = "home" }: { excludeIds: string[]; variant?: "home" | "list" }) {
  const { t } = useI18n();
  const [cars, setCars] = useState<Vehicle[] | null>(null);

  useEffect(() => {
    let active = true;
    const taste = loadTaste();
    const sort = taste?.order === "price_desc" ? "price_desc" : taste?.order === "price_asc" ? "price_asc" : "newest";
    const band = taste ? TIER_BAND[tasteTier(taste)] : {};

    // Keep the same spending league as the picks: a premium buyer gets other
    // premium cars, a value buyer other affordable cars. If the garage has
    // nothing in that league, widen to every price instead of showing nothing.
    async function load() {
      const inLeague = await api.vehicles({ pageSize: 12, sort, ...band });
      if (inLeague.data.length) return inLeague.data;
      const anything = await api.vehicles({ pageSize: 12, sort });
      return anything.data;
    }

    load()
      .then((data) => {
        if (!active) return;
        const skip = new Set(excludeIds);
        const pool = data.filter((car) => car.status === "active" && !skip.has(car.id));
        const ranked = taste ? [...rankForTaste(pool, taste).matches, ...rankForTaste(pool, taste).others] : pool;
        setCars(ranked.slice(0, 4));
      })
      .catch(() => {
        if (active) setCars([]);
      });
    return () => {
      active = false;
    };
    // The list this block follows only grows; extra ids are already filtered
    // when it mounts, so a refetch on every new page would repeat itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (cars === null) {
    return (
      <div className="mt-7 grid grid-cols-2 gap-2.5 md:mt-10 md:gap-4 xl:grid-cols-4">
        {[0, 1].map((index) => (
          <CarCardSkeleton key={index} light={variant === "list"} />
        ))}
      </div>
    );
  }
  if (!cars.length) return null;

  return (
    <section className="mt-7 md:mt-10">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2
            className={`flex items-center gap-2 text-[16px] font-extrabold leading-tight tracking-[-0.02em] md:text-[18px] ${
              variant === "home" ? "text-white" : "text-ink"
            }`}
          >
            <span className={`h-4 w-[3px] rounded-full ${variant === "home" ? "bg-white" : "bg-ink"}`} />
            {t("taste.others")}
          </h2>
          <p className={`mt-1 text-[10.5px] ${variant === "home" ? "text-white/55" : "text-ink/50"}`}>
            {t("taste.othersHint")}
          </p>
        </div>
        <Link
          href="/cars"
          className={`inline-flex shrink-0 items-center gap-1 text-[11.5px] font-semibold ${
            variant === "home" ? "text-white/90" : "text-ink/70"
          }`}
        >
          {t("home.seeAll")} <ArrowRight className="size-3.5" />
        </Link>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2.5 md:gap-4 xl:grid-cols-4">
        {cars.map((car) => (
          <CarCard key={car.id} car={car} />
        ))}
      </div>
    </section>
  );
}
