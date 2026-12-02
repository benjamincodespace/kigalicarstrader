"use client";

import { ChevronDown } from "lucide-react";
import { CURRENCIES, useCurrency, type CurrencyCode } from "@/lib/currency";

/** Compact currency picker for the desktop top bar. */
export function CurrencySelect({ dark = false }: { dark?: boolean }) {
  const { currency, setCurrency } = useCurrency();

  return (
    <label className="relative block">
      <span className="sr-only">Currency</span>
      <select
        aria-label="Currency"
        value={currency}
        onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
        className={`h-8 cursor-pointer appearance-none rounded-full border py-0 pl-3 pr-7 text-[11px] font-bold outline-none transition-colors ${
          dark
            ? "border-white/20 bg-white/10 text-white hover:bg-white/15"
            : "border-ink/10 bg-white/80 text-ink hover:bg-white"
        }`}
      >
        {CURRENCIES.map((c) => (
          <option key={c.code} value={c.code} className="text-ink">
            {c.label}
          </option>
        ))}
      </select>
      <ChevronDown
        className={`pointer-events-none absolute right-2 top-1/2 size-3 -translate-y-1/2 ${
          dark ? "text-white/70" : "text-ink/50"
        }`}
        strokeWidth={2.5}
      />
    </label>
  );
}
