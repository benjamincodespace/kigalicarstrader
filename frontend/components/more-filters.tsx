"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { GlassSelect } from "./glass-select";
import { useCurrency } from "@/lib/currency";
import { useI18n } from "@/lib/i18n";
import {
  FUEL_OPTIONS,
  LOCATION_OPTIONS,
  POPULAR_FILTERS,
  PRICE_MAX,
  YEAR_OPTIONS,
  glassField,
  type FilterPatch,
} from "@/lib/filters";

export type MoreFiltersInitial = {
  year?: string;
  fuel?: string;
  location?: string;
  min?: number;
  max?: number;
};

type Props = {
  initial?: MoreFiltersInitial;
  onApply: (patch: FilterPatch) => void;
  onClear?: () => void;
  activeCount?: number;
};

/** Frosted-glass filter card for desktop; phones keep the modal sheet. */
export function MoreFiltersPanel({ initial, onApply, onClear, activeCount = 0 }: Props) {
  const { format } = useCurrency();
  const { t } = useI18n();
  const yearOptions = YEAR_OPTIONS.map((o) => (o.value === "" ? { ...o, label: t("cars.anyYear") } : o));
  const fuelOptions = FUEL_OPTIONS.map((o) => (o.value === "" ? { ...o, label: t("cars.anyFuel") } : o));
  const locationOptions = LOCATION_OPTIONS.map((o) =>
    o.value === "" ? { ...o, label: t("cars.anyLocation") } : o,
  );
  const [draft, setDraft] = useState({
    min: initial?.min ?? 0,
    max: initial?.max ?? PRICE_MAX,
    year: initial?.year ?? "",
    fuel: initial?.fuel ?? "",
    location: initial?.location ?? "",
  });

  const applyDraft = () =>
    onApply({
      minPrice: draft.min ? String(draft.min) : undefined,
      maxPrice: draft.max < PRICE_MAX ? String(draft.max) : undefined,
      year: draft.year || undefined,
      fuel: draft.fuel || undefined,
      location: draft.location || undefined,
    });

  return (
    <div className="rounded-[26px] border border-white/60 bg-white/55 p-5 text-ink shadow-[0_18px_45px_rgba(0,0,0,0.12),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-2xl backdrop-saturate-150 md:max-h-[calc(100vh-7rem)] md:overflow-y-auto">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-[12.5px] font-extrabold">
          <SlidersHorizontal className="size-4" /> {t("filters.title")}
        </p>
        {activeCount > 0 && onClear && (
          <button
            onClick={onClear}
            className="text-[10px] font-bold text-ink/55 underline underline-offset-2"
          >
            {t("filters.clear")}
          </button>
        )}
      </div>

      <div className="mt-4">
        <p className="text-[11px] font-bold">{t("filters.priceRange")}</p>
        <p className="mt-1 text-[11px] text-ink/60">
          {format(draft.min)} – {draft.max >= PRICE_MAX ? `${format(PRICE_MAX)}+` : format(draft.max)}
        </p>
        <input
          type="range"
          min={0}
          max={PRICE_MAX}
          step={1_000_000}
          value={draft.max}
          onChange={(e) => setDraft({ ...draft, max: Number(e.target.value) })}
          className="mt-3 w-full accent-black"
          aria-label={t("cars.maxPrice")}
        />
      </div>

      <div className="mt-4 space-y-3">
        <label className="block text-[11px] font-bold">
          {t("filters.year")}
          <GlassSelect
            value={draft.year}
            onChange={(v) => setDraft({ ...draft, year: v })}
            ariaLabel={t("filters.year")}
            placeholder={t("cars.anyYear")}
            options={yearOptions}
            className={glassField}
          />
        </label>
        <label className="block text-[11px] font-bold">
          {t("filters.fuelType")}
          <GlassSelect
            value={draft.fuel}
            onChange={(v) => setDraft({ ...draft, fuel: v })}
            ariaLabel={t("filters.fuelType")}
            placeholder={t("cars.anyFuel")}
            options={fuelOptions}
            className={glassField}
          />
        </label>
        <label className="block text-[11px] font-bold">
          {t("filters.location")}
          <GlassSelect
            value={draft.location}
            onChange={(v) => setDraft({ ...draft, location: v })}
            ariaLabel={t("filters.location")}
            placeholder={t("cars.anyLocation")}
            options={locationOptions}
            className={glassField}
          />
        </label>
      </div>

      <button
        onClick={applyDraft}
        className="mt-4 h-10 w-full rounded-full bg-ink text-[11.5px] font-bold text-white"
      >
        {t("filters.apply")}
      </button>

      <p className="mt-5 text-[11px] font-bold">{t("filters.popular")}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {POPULAR_FILTERS.map((f) => (
          <button
            key={f.label}
            onClick={() => onApply(f.patch)}
            className="rounded-full border border-ink/15 bg-white/60 px-2.5 py-1.5 text-[10.5px] font-medium transition hover:border-ink/40"
          >
            {f.label === "Used" ? t("cars.used") : f.label}
          </button>
        ))}
      </div>
    </div>
  );
}
