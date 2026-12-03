"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Bell, CarFront, ChevronDown, ChevronRight, Loader2, RefreshCw, Search, SlidersHorizontal, Tag, User, X } from "lucide-react";
import { CarCard } from "@/components/car-card";
import { GlassSelect } from "@/components/glass-select";
import { MoreFiltersPanel } from "@/components/more-filters";
import { Logo } from "@/components/logo";
import { api, isOffline } from "@/lib/api";
import { demoVehicles } from "@/lib/demo";
import { localDislikeIDs } from "@/lib/dislikes";
import { applyCarPreferences, CAR_ACTIONS_EVENT } from "@/lib/car-actions";
import { cachedList, listKey, prefetchSoon, put } from "@/lib/prefetch";
import { FUEL_OPTIONS, LOCATION_OPTIONS, POPULAR_FILTERS, PRICE_MAX, YEAR_OPTIONS, glassField } from "@/lib/filters";
import { useCurrency } from "@/lib/currency";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import type { Meta, Vehicle } from "@/lib/types";

const PAGE_SIZE = 6;

function CarsView() {
  const params = useSearchParams();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { format } = useCurrency();
  const { t } = useI18n();

  const q = params.get("q") ?? "";
  const condition = params.get("condition") ?? "";
  const fuel = params.get("fuel") ?? "";
  const year = params.get("year") ?? "";
  const location = params.get("location") ?? "";
  const transmission = params.get("transmission") ?? "";
  const bodyType = params.get("bodyType") ?? "";
  const maxPrice = params.get("maxPrice") ?? "";
  const minPrice = params.get("minPrice") ?? "";
  const mine = params.get("mine") === "true";
  const page = Number(params.get("page") ?? 1);
  const cacheKey = listKey(params.toString());

  // Reopening this exact search (back from a car, the bottom dock) paints the
  // results already in memory while the fresh request runs underneath.
  const [cars, setCars] = useState<Vehicle[]>(() => cachedList(params.toString())?.cars ?? []);
  const [hidden, setHidden] = useState<string[]>([]);
  const [meta, setMeta] = useState<Meta | null>(() => cachedList(params.toString())?.meta ?? null);
  const [loading, setLoading] = useState(() => !cachedList(params.toString()));
  const [offline, setOffline] = useState(false);
  const [search, setSearch] = useState(q);
  // "More Filters" on the home screen lands here with the filter sheet open.
  const [sheet, setSheet] = useState(params.get("filters") === "1");
  const [priceOpen, setPriceOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveNote, setSaveNote] = useState("");
  const [draft, setDraft] = useState({
    min: Number(minPrice) || 0,
    max: Number(maxPrice) || PRICE_MAX,
    year,
    fuel,
    location,
    transmission,
    bodyType,
  });

  useEffect(() => setSearch(q), [q]);

  // Cars the buyer removed stay out of the listing, here and after a reload.
  useEffect(() => {
    if (!user) return;
    let active = true;
    api
      .dislikes(1, 48)
      .then(({ data }) => {
        if (active) setHidden([...data.map((row) => row.vehicle.id), ...localDislikeIDs()]);
      })
      .catch(() => {
        if (active) setHidden(localDislikeIDs());
      });
    return () => {
      active = false;
    };
  }, [user]);

  const dropCard = (id: string) => {
    setCars((prev) => prev.filter((c) => c.id !== id));
    setHidden((prev) => [...prev, id]);
  };

  // The home feed ranks cars with the on-device model; the listing uses the
  // same rules so "best for you" stays consistent on both screens. The sheet
  // stores its choices locally, so re-rank the moment one is picked.
  const [prefsVersion, setPrefsVersion] = useState(0);
  useEffect(() => {
    const sync = () => setPrefsVersion((value) => value + 1);
    window.addEventListener(CAR_ACTIONS_EVENT, sync);
    return () => window.removeEventListener(CAR_ACTIONS_EVENT, sync);
  }, []);

  // Only the newest retrieval may write to state: fast filter/page changes used
  // to leave several requests in flight and let an older one overwrite the
  // latest results, which looked like the list looping back to old cars.
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    setLoading(true);
    try {
      const { data, meta: m } = await api.vehicles({
        q,
        condition,
        fuel,
        year,
        location,
        transmission,
        bodyType,
        minPrice: minPrice || undefined,
        maxPrice: maxPrice || undefined,
        mine: mine || undefined,
        page,
        pageSize: PAGE_SIZE,
        sort: "newest",
      });
      if (request !== requestRef.current) return;
      put(cacheKey, { cars: data, meta: m ?? null });
      if (page === 1) prefetchSoon(data.map((car) => car.id));
      setCars(data);
      setMeta(m ?? null);
      setOffline(false);
    } catch (err) {
      if (request !== requestRef.current) return;
      if (isOffline(err)) {
        const filtered = demoVehicles.filter(
          (v) =>
            (!q || `${v.make} ${v.model}`.toLowerCase().includes(q.toLowerCase())) &&
            (!condition || v.condition === condition) &&
            (!fuel || v.fuel === fuel),
        );
        const start = (page - 1) * PAGE_SIZE;
        setCars(filtered.slice(start, start + PAGE_SIZE));
        setMeta({
          page,
          pageSize: PAGE_SIZE,
          total: filtered.length,
          totalPages: Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)),
        });
        setOffline(true);
      }
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [q, condition, fuel, year, location, transmission, bodyType, minPrice, maxPrice, mine, page, cacheKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const apply = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params.toString());
    Object.entries(patch).forEach(([k, v]) => {
      if (v === undefined || v === "") next.delete(k);
      else next.set(k, v);
    });
    next.delete("page");
    setSheet(false);
    setPriceOpen(false);
    router.push(`/cars?${next.toString()}`);
  };

  const applyDraft = () =>
    apply({
      minPrice: draft.min ? String(draft.min) : undefined,
      maxPrice: draft.max < PRICE_MAX ? String(draft.max) : undefined,
      year: draft.year || undefined,
      fuel: draft.fuel || undefined,
      location: draft.location || undefined,
    });

  const activeFilters = ["q", "condition", "fuel", "year", "location", "transmission", "bodyType", "minPrice", "maxPrice"]
    .map((key) => [key, params.get(key)] as const)
    .filter(([, value]) => Boolean(value));

  function openSaveSearch() {
    if (!user) {
      setSaveNote("Only the administrator can save searches.");
      return;
    }
    if (activeFilters.length === 0) {
      setSaveNote(t("cars.filterFirst"));
      return;
    }
    const label = activeFilters
      .slice(0, 2)
      .map(([key, value]) => `${key === "q" ? "“" + value + "”" : value}`)
      .join(" · ");
    setSaveName(label || "My saved search");
    setSaveNote("");
    setSaveOpen(true);
  }

  async function saveSearch() {
    if (!saveName.trim()) {
      setSaveNote(t("cars.giveName"));
      return;
    }
    const payload: Record<string, string> = {};
    activeFilters.forEach(([key, value]) => {
      if (value) payload[key] = value;
    });
    setSaveBusy(true);
    setSaveNote("");
    try {
      await api.createSavedSearch(saveName.trim(), payload);
      setSaveOpen(false);
      setSaveNote(t("cars.savedNote"));
    } catch (err) {
      setSaveNote(err instanceof Error ? err.message : t("cars.saveFailed"));
    } finally {
      setSaveBusy(false);
    }
  }

  const chip = (active: boolean) =>
    `inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[10.5px] font-semibold transition ${
      active ? "border-ink bg-ink text-white" : "border-ink/15 bg-white text-ink hover:border-ink/40"
    }`;

  // "Any Year" / "Any Fuel" / "Any location" follow the selected language.
  const yearOptions = YEAR_OPTIONS.map((o) => (o.value === "" ? { ...o, label: t("cars.anyYear") } : o));
  const fuelOptions = FUEL_OPTIONS.map((o) => (o.value === "" ? { ...o, label: t("cars.anyFuel") } : o));
  const locationOptions = LOCATION_OPTIONS.map((o) =>
    o.value === "" ? { ...o, label: t("cars.anyLocation") } : o,
  );

  const pages = Math.max(1, meta?.totalPages ?? 1);
  // Same model and mute/"see less" rules as home. If muting would empty an
  // explicit search, keep the matching cars instead of showing "no match".
  const visible = useMemo(() => {
    const shown = cars.filter((c) => !hidden.includes(c.id));
    const ranked = applyCarPreferences(shown);
    return ranked.length ? ranked : shown;
  }, [cars, hidden, prefsVersion]);

  const pageHref = (n: number) =>
    `/cars?${new URLSearchParams({ ...Object.fromEntries(params.entries()), page: String(n) }).toString()}`;

  // A window around the current page, so "previous/next" never circles back
  // onto the page you are already on.
  const pageNumbers = useMemo(() => {
    const size = Math.min(pages, 5);
    const start = Math.min(Math.max(1, page - 2), Math.max(1, pages - size + 1));
    return Array.from({ length: size }, (_, i) => start + i);
  }, [page, pages]);

  return (
    <main className="app-column relative bg-[#F4F4F5]">
      <section className="relative overflow-hidden bg-ink text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/hero-cars.jpg" alt="" className="absolute inset-0 h-full w-full object-cover object-[62%_center] opacity-90" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.85)_0%,rgba(0,0,0,0.35)_38%,rgba(0,0,0,0.78)_100%)]" />
        <div className="relative px-4 pb-7 pt-4 md:px-8 md:pb-10 md:pt-6 lg:px-10">
          <div className="flex items-start justify-between">
            <Logo size="sm" />
            <div className="flex items-center gap-2 pt-0.5">
              <button aria-label={t("cars.search")} onClick={() => document.getElementById("cars-search")?.focus()} className="grid size-9 place-items-center">
                <Search className="size-[21px]" strokeWidth={2} />
              </button>
              {user ? (
                <Link href="/account" aria-label={t("cars.accountAria")} className="grid size-9 place-items-center rounded-full bg-white text-ink">
                  <User className="size-5" strokeWidth={2.2} />
                </Link>
              ) : (
                <span aria-hidden className="grid size-9 place-items-center rounded-full bg-white text-ink">
                  <User className="size-5" strokeWidth={2.2} />
                </span>
              )}
            </div>
          </div>

          <div className="mt-9 md:mt-14">
            <h1 className="text-[38px] font-extrabold leading-none tracking-[-0.045em] md:text-[56px]">{mine ? t("cars.mineTitle") : t("cars.title")}</h1>
            <p className="mt-2 max-w-[175px] text-[14.5px] font-medium italic leading-[1.2] md:mt-3 md:max-w-[260px] md:text-[17px]">
              {t("cars.tagline1")}
              <br />
              {t("cars.tagline2")}
              <svg viewBox="0 0 90 8" className="mt-1 h-2 w-24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                <path d="M2 6c22-4 48-5 86-2" strokeLinecap="round" />
              </svg>
            </p>
          </div>
        </div>
      </section>

      <div className="px-3.5 pt-4 md:px-6 md:pt-6 lg:px-8">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            apply({ q: search.trim() || undefined });
          }}
          className="flex items-center gap-2 rounded-full border border-black/10 bg-white p-1.5 pl-4 shadow-[0_2px_10px_rgba(0,0,0,0.05)]"
        >
          <Search className="size-[18px] shrink-0 text-ink/60" strokeWidth={2.2} />
          <input
            id="cars-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("cars.searchPlaceholder")}
            maxLength={60}
            aria-label={t("cars.searchAria")}
            className="min-w-0 flex-1 bg-transparent py-2 text-[11.5px] outline-none placeholder:text-ink/50"
          />
          <button className="h-9 shrink-0 rounded-full bg-ink px-4 text-[11px] font-bold text-white">{t("cars.search")}</button>
        </form>

        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar md:flex-wrap md:overflow-visible">
          <button className={chip(!condition)} onClick={() => apply({ condition: undefined })}>
            {t("cars.all")}
          </button>
          <button className={chip(condition === "new")} onClick={() => apply({ condition: "new" })}>
            <CarFront className="size-3.5" /> {t("cars.new")}
          </button>
          <button className={chip(condition === "used")} onClick={() => apply({ condition: "used" })}>
            <RefreshCw className="size-3.5" /> {t("cars.used")}
          </button>
          <button className={chip(!!maxPrice)} onClick={() => setPriceOpen((v) => !v)}>
            <Tag className="size-3.5" /> {t("cars.price")} <ChevronDown className="size-3" />
          </button>
          <button className={`${chip(sheet)} md:hidden`} onClick={() => setSheet(true)}>
            <SlidersHorizontal className="size-3.5" /> {t("home.moreFilters")} <ChevronDown className="size-3" />
          </button>
          <button className={chip(false)} onClick={openSaveSearch}>
            <Bell className="size-3.5" /> {t("cars.saveSearch")}
          </button>
        </div>

        {saveNote && (
          <p className="mt-2 rounded-full bg-white px-3 py-1.5 text-center text-[9.5px] text-ink/60">{saveNote}</p>
        )}

        {priceOpen && (
          <div className="mt-2 rounded-2xl border border-black/10 bg-white p-2 shadow-[0_10px_30px_rgba(0,0,0,0.08)]">
            {[20_000_000, 40_000_000, 80_000_000].map((p) => (
              <button
                key={p}
                onClick={() => apply({ maxPrice: String(p) })}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[12px] font-medium hover:bg-black/5"
              >
                {t("cars.under", { price: format(p) })}
                {Number(maxPrice) === p && <span className="size-1.5 rounded-full bg-ink" />}
              </button>
            ))}
          </div>
        )}

        <div className="md:grid md:grid-cols-[290px_minmax(0,1fr)] md:gap-6 md:px-8 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-8 lg:px-10 2xl:grid-cols-[320px_minmax(0,1fr)] 2xl:px-12">
          {/* Desktop-only frosted filter panel, pinned beside the listings;
              phones keep the bottom sheet. */}
          <aside className="hidden md:block">
            <div className="sticky top-24">
            <MoreFiltersPanel
              key={params.toString()}
              initial={{
                year,
                fuel,
                location,
                min: Number(minPrice) || 0,
                max: Number(maxPrice) || PRICE_MAX,
              }}
              onApply={apply}
              onClear={() => router.push("/cars")}
              activeCount={activeFilters.length}
            />
            </div>
          </aside>

          <div className="min-w-0">
        {offline && (
          <p className="mt-3 rounded-full bg-white px-3 py-1.5 text-center text-[9.5px] text-ink/60">
            {t("cars.offline")}
          </p>
        )}

        {loading && visible.length === 0 ? (
          <div className="mt-3 grid grid-cols-2 gap-2.5 md:mt-5 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-56 animate-pulse rounded-2xl bg-white" />
            ))}
          </div>
        ) : visible.length ? (
          <div className="mt-3 grid grid-cols-2 gap-2.5 md:mt-5 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
            {visible.map((c) => (
              <CarCard key={c.id} car={c} onRemove={dropCard} />
            ))}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-dashed border-ink/20 bg-white p-8 text-center">
            <p className="text-sm font-bold">{t("cars.noMatch")}</p>
            <p className="mt-1 text-[11.5px] text-ink/60">{t("cars.tryDifferent")}</p>
            <Link href="/cars" className="mt-4 inline-block rounded-full border border-ink px-4 py-2 text-[11.5px] font-semibold">
              {t("cars.clearFilters")}
            </Link>
          </div>
        )}

        {pages > 1 && (
          <div className="mt-5 flex items-center justify-center gap-1.5 md:mt-7">
            {pageNumbers.map((n) => (
              <Link
                key={n}
                href={pageHref(n)}
                className={`grid size-8 place-items-center rounded-full text-[11.5px] font-semibold ${
                  page === n ? "bg-ink text-white" : "border border-ink/20 bg-white text-ink"
                }`}
              >
                {n}
              </Link>
            ))}
            {page < pages && (
              <Link aria-label={t("cars.nextPage")} href={pageHref(page + 1)} className="grid size-8 place-items-center rounded-full border border-ink/20 bg-white text-ink">
                <ChevronRight className="size-4" />
              </Link>
            )}
          </div>
        )}
          </div>
        </div>

        <div className="h-32 md:h-24" />
      </div>

      {saveOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-5" onClick={() => setSaveOpen(false)}>
          <div className="w-full max-w-[380px] rounded-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-[15px] font-extrabold">{t("cars.saveSearchTitle")}</h2>
            <p className="mt-1 text-[10.5px] text-ink/55">{t("cars.saveSearchBody")}</p>
            <input
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              maxLength={60}
              placeholder={t("cars.searchName")}
              className="mt-3 h-10 w-full rounded-full bg-[#F1F1F2] px-4 text-[11.5px] outline-none"
              aria-label={t("cars.searchName")}
            />
            <div className="mt-3 flex gap-2">
              <button onClick={() => setSaveOpen(false)} className="h-9 flex-1 rounded-full border border-ink/20 text-[11px] font-bold">
                {t("cars.cancel")}
              </button>
              <button
                onClick={() => void saveSearch()}
                disabled={saveBusy || !saveName.trim()}
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-ink text-[11px] font-bold text-white disabled:opacity-50"
              >
                {saveBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Bell className="size-3.5" />} {t("cars.save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {sheet && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 md:items-center md:p-6" onClick={() => setSheet(false)}>
          <div
            className="max-h-[85vh] w-full max-w-[460px] overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 md:max-h-[80vh] md:max-w-[560px] md:rounded-3xl md:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-extrabold">{t("cars.filtersTitle")}</h2>
              <button aria-label={t("cars.closeFilters")} onClick={() => setSheet(false)} className="grid size-8 place-items-center rounded-full bg-black/5">
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-5">
              <p className="text-[12px] font-bold">{t("cars.priceRange")}</p>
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

            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="text-[11px] font-bold">
                {t("cars.year")}
                <GlassSelect
                  value={draft.year}
                  onChange={(v) => setDraft({ ...draft, year: v })}
                  ariaLabel={t("cars.year")}
                  placeholder={t("cars.anyYear")}
                  options={yearOptions}
                  className={glassField}

                />
              </label>
              <label className="text-[11px] font-bold">
                {t("cars.fuelType")}
                <GlassSelect
                  value={draft.fuel}
                  onChange={(v) => setDraft({ ...draft, fuel: v })}
                  ariaLabel={t("cars.fuelType")}
                  placeholder={t("cars.anyFuel")}
                  options={fuelOptions}
                  className={glassField}

                />
              </label>
              <label className="text-[11px] font-bold">
                {t("cars.location")}
                <GlassSelect
                  value={draft.location}
                  onChange={(v) => setDraft({ ...draft, location: v })}
                  ariaLabel={t("cars.location")}
                  placeholder={t("cars.anyLocation")}
                  options={locationOptions}
                  className={glassField}

                />
              </label>
              <div className="flex items-end">
                <button
                  onClick={applyDraft}
                  className="h-10 w-full rounded-full bg-ink text-[11.5px] font-bold text-white"
                >
                  {t("cars.applyFilters")}
                </button>
              </div>
            </div>

            <p className="mt-6 text-[11px] font-bold">{t("cars.popular")}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {POPULAR_FILTERS.map((f) => (
                <button
                  key={f.label}
                  onClick={() => apply(f.patch as Record<string, string>)}
                  className="rounded-full border border-ink/15 px-3 py-1.5 text-[11px] font-medium"
                >
                  {f.label === "Used" ? t("cars.used") : f.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default function CarsPage() {
  return (
    <Suspense fallback={<main className="app-column bg-[#F4F4F5]" />}>
      <CarsView />
    </Suspense>
  );
}
