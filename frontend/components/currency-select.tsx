"use client";

import { GlassSelect } from "@/components/glass-select";
import { CURRENCIES, useCurrency, type CurrencyCode } from "@/lib/currency";

/** Compact currency picker for the desktop top bar. */
export function CurrencySelect({ dark = false }: { dark?: boolean }) {
  const { currency, setCurrency } = useCurrency();

  return (
    <GlassSelect
      value={currency}
      onChange={(value) => setCurrency(value as CurrencyCode)}
      options={CURRENCIES.map((c) => ({ value: c.code, label: c.label }))}
      ariaLabel="Currency"
      align="right"
      menuClassName="min-w-[150px]"
      className={`h-8 rounded-full border py-0 pl-3 pr-2.5 text-[11px] font-bold ${
        dark
          ? "border-white/20 bg-white/10 text-white hover:bg-white/15"
          : "border-ink/10 bg-white/80 text-ink hover:bg-white"
      }`}
    />
  );
}
