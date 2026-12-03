"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type CurrencyCode = "RWF" | "USD" | "EUR" | "CNY" | "JPY";

type CurrencyInfo = {
  code: CurrencyCode;
  label: string;
  /** Prefix used when printing a price. */
  symbol: string;
};

export const CURRENCIES: CurrencyInfo[] = [
  { code: "RWF", label: "RWF", symbol: "RWF " },
  { code: "USD", label: "$ USD", symbol: "$" },
  { code: "EUR", label: "€ EUR", symbol: "€" },
  { code: "CNY", label: "CNY ¥", symbol: "CN¥" },
  { code: "JPY", label: "JPY ¥", symbol: "¥" },
];

const CURRENCY_KEY = "kct:currency";
const RATES_KEY = "kct:rates";
const RATES_MAX_AGE = 60 * 60 * 1000;

/** Rates are RWF → currency, so a price is `rwf * rate`. */
type Rates = Record<CurrencyCode, number>;

// Used only until the live feed answers (or when the visitor is offline).
const FALLBACK_RATES: Rates = { RWF: 1, USD: 0.000675, EUR: 0.000617, CNY: 0.004504, JPY: 0.106968 };

type CurrencyContextValue = {
  currency: CurrencyCode;
  setCurrency: (code: CurrencyCode) => void;
  /** Formats an amount stored in RWF using the live rate. */
  format: (rwf: number) => string;
  /** Like format, but a car without a price reads "Price on request". */
  formatPrice: (rwf: number) => string;
  /** RWF → selected currency rate, e.g. 0.000675 for USD. */
  rate: number;
  /** Converts an amount typed in the selected currency back to RWF. */
  toRwf: (amount: number) => number;
};

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  // RWF is the default for every visitor; the saved choice is applied after
  // mount so the server and first client render agree.
  const [currency, setCurrencyState] = useState<CurrencyCode>("RWF");
  const [rates, setRates] = useState<Rates>(FALLBACK_RATES);

  useEffect(() => {
    const saved = window.localStorage.getItem(CURRENCY_KEY);
    if (saved && CURRENCIES.some((c) => c.code === saved)) {
      setCurrencyState(saved as CurrencyCode);
    }

    let fresh = false;
    try {
      const cached = JSON.parse(window.localStorage.getItem(RATES_KEY) || "null") as
        | { rates: Partial<Rates>; at: number }
        | null;
      if (cached?.rates) setRates({ ...FALLBACK_RATES, ...cached.rates });
      fresh = Boolean(cached?.at && Date.now() - cached.at < RATES_MAX_AGE);
    } catch {
      // Ignore a corrupt cache and fetch below.
    }
    if (fresh) return;

    let cancelled = false;
    fetch("https://open.er-api.com/v6/latest/RWF")
      .then((res) => res.json())
      .then((data) => {
        if (cancelled || data?.result !== "success" || !data?.rates) return;
        const next: Rates = {
          RWF: 1,
          USD: data.rates.USD,
          EUR: data.rates.EUR,
          CNY: data.rates.CNY,
          JPY: data.rates.JPY,
        };
        if (!next.USD || !next.EUR || !next.CNY || !next.JPY) return;
        setRates(next);
        window.localStorage.setItem(RATES_KEY, JSON.stringify({ rates: next, at: Date.now() }));
      })
      .catch(() => {
        // Offline: keep the cached or fallback rates.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const setCurrency = useCallback((code: CurrencyCode) => {
    setCurrencyState(code);
    window.localStorage.setItem(CURRENCY_KEY, code);
  }, []);

  const rate = rates[currency] || FALLBACK_RATES[currency];

  const format = useCallback(
    (rwf: number) => {
      const info = CURRENCIES.find((c) => c.code === currency) ?? CURRENCIES[0];
      const value = Math.round((Number.isFinite(rwf) ? rwf : 0) * rate);
      return `${info.symbol}${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)}`;
    },
    [currency, rate],
  );

  const toRwf = useCallback(
    (amount: number) => (Number.isFinite(amount) ? amount / (rate || 1) : 0),
    [rate],
  );

  // Listings may be published without a price: the admin can leave it empty.
  const formatPrice = useCallback(
    (rwf: number) => (Number.isFinite(rwf) && rwf > 0 ? format(rwf) : "Price on request"),
    [format],
  );

  const value = useMemo(
    () => ({ currency, setCurrency, format, formatPrice, rate, toRwf }),
    [currency, setCurrency, format, formatPrice, rate, toRwf],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  const ctx = useContext(CurrencyContext);
  if (!ctx) throw new Error("useCurrency must be used inside CurrencyProvider");
  return ctx;
}
