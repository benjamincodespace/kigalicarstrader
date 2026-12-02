"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Bell, CarFront, ChevronDown, ChevronRight, Loader2, RefreshCw, Search, SlidersHorizontal, Tag, User, X } from "lucide-react";
import { CarCard } from "@/components/car-card";
import { GlassSelect } from "@/components/glass-select";
import { Logo } from "@/components/logo";
import { api, isOffline } from "@/lib/api";
import { demoVehicles } from "@/lib/demo";
import { localDislikeIDs } from "@/lib/dislikes";
import { cachedList, listKey, prefetchSoon, put } from "@/lib/prefetch";
import { useAuth } from "@/lib/auth";
import type { Meta, Vehicle } from "@/lib/types";

const PRICE_MAX = 100_000_000;
const PAGE_SIZE = 6;

const YEAR_OPTIONS = [
  { value: "", label: "Any Year" },
  ...Array.from({ length: 10 }, (_, i) => new Date().getFullYear() - i).map((y) => ({
    value: String(y),
    label: String(y),
  })),
];
const FUEL_OPTIONS = [
  { value: "", label: "Any Fuel" },
  ...["Petrol", "Diesel", "Hybrid", "Electric"].map((f) => ({ value: f, label: f })),
];
const LOCATION_OPTIONS = [
  { value: "", label: "Any location" },
  ...["Kigali", "Huye", "Musanze", "Rubavu"].map((l) => ({ value: l, label: l })),
];
const POPULAR_FILTERS: { label: string; patch: Record<string, string> }[] = [
  { label: "Automatic", patch: { transmission: "Automatic" } },
  { label: "Diesel", patch: { fuel: "Diesel" } },
  { label: "SUV", patch: { bodyType: "SUV" } },
  { label: "Used", patch: { condition: "used" } },
];
// Frosted field styling shared by the filter sheet and the desktop panel.
const glassField =
  "mt-1 h-10 w-full rounded-xl border border-white/70 bg-white/70 px-3 text-[11.5px] font-medium backdrop-blur-xl shadow-[0_4px_16px_rgba(0,0,0,0.06)]";

function CarsView() {
  const params = useSearchParams();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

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

  // "My listings" needs an account; send signed-out visitors to login once the
  // session check has finished. The guard fires at most once per visit so a
  // failed session check cannot bounce the user between login and this page.
  const askedForAuth = useRef(false);
  useEffect(() => {
    if (!mine || authLoading || user || askedForAuth.current) return;
    askedForAuth.current = true;
    router.replace(`/login?redirect=${encodeURIComponent("/cars?mine=true")}`);
  }, [mine, authLoading, user, router]);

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
      router.push("/login?redirect=/cars");
      return;
    }
    if (activeFilters.length === 0) {
      setSaveNote("Apply at least one filter first, then save it.");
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
      setSaveNote("Give this search a name.");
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
      setSaveNote("Saved — you'll be notified when a matching car is listed.");
    } catch (err) {
      setSaveNote(err instanceof Error ? err.message : "Could not save this search");
    } finally {
      setSaveBusy(false);
    }
  }

  const chip = (active: boolean) =>
    `inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[10.5px] font-semibold transition ${
      active ? "border-ink bg-ink text-white" : "border-ink/15 bg-white text-ink hover:border-ink/40"
    }`;

  const pages = Math.max(1, meta?.totalPages ?? 1);
  const visible = cars.filter((c) => !hidden.includes(c.id));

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
              <button aria-label="Search" onClick={() => document.getElementById("cars-search")?.focus()} className="grid size-9 place-items-center">
                <Search className="size-[21px]" strokeWidth={2} />
              </button>
              <Link href={user ? "/account" : "/login"} aria-label="Account" className="grid size-9 place-items-center rounded-full bg-white text-ink">
                <User className="size-5" strokeWidth={2.2} />
              </Link>
            </div>
          </div>

          <div className="mt-9 md:mt-14">
            <h1 className="text-[38px] font-extrabold leading-none tracking-[-0.045em] md:text-[56px]">{mine ? "My Listings" : "All Cars"}</h1>
            <p className="mt-2 max-w-[175px] text-[14.5px] font-medium italic leading-[1.2] md:mt-3 md:max-w-[260px] md:text-[17px]">
              Discover the best cars
              <br />
              in Kigali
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
            placeholder="Search cars by brand, model..."
            maxLength={60}
            aria-label="Search cars"
            className="min-w-0 flex-1 bg-transparent py-2 text-[11.5px] outline-none placeholder:text-ink/50"
          />
          <button className="h-9 shrink-0 rounded-full bg-ink px-4 text-[11px] font-bold text-white">Search</button>
        </form>

        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar md:flex-wrap md:overflow-visible">
          <button className={chip(!condition)} onClick={() => apply({ condition: undefined })}>
            All
          </button>
          <button className={chip(condition === "new")} onClick={() => apply({ condition: "new" })}>
            <CarFront className="size-3.5" /> New
          </button>
          <button className={chip(condition === "used")} onClick={() => apply({ condition: "used" })}>
            <RefreshCw className="size-3.5" /> Used
          </button>
          <button className={chip(!!maxPrice)} onClick={() => setPriceOpen((v) => !v)}>
            <Tag className="size-3.5" /> Price <ChevronDown className="size-3" />
          </button>
          <button className={`${chip(sheet)} md:hidden`} onClick={() => setSheet(true)}>
            <SlidersHorizontal className="size-3.5" /> More Filters <ChevronDown className="size-3" />
          </button>
          <button className={chip(false)} onClick={openSaveSearch}>
            <Bell className="size-3.5" /> Save search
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
                Under RWF {(p / 1_000_000).toFixed(0)}M
                {Number(maxPrice) === p && <span className="size-1.5 rounded-full bg-ink" />}
              </button>
            ))}
          </div>
        )}

        <div className="md:grid md:grid-cols-[280px_minmax(0,1fr)] md:items-start md:gap-5 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-6">
          {/* Desktop-only frosted filter panel; phones keep the bottom sheet. */}
          <aside className="sticky top-20 hidden self-start md:block">
            <div className="rounded-[26px] border border-white/60 bg-white/55 p-5 shadow-[0_18px_45px_rgba(0,0,0,0.12),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-2xl backdrop-saturate-150">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-1.5 text-[12.5px] font-extrabold">
                  <SlidersHorizontal className="size-4" /> More Filters
                </p>
                {activeFilters.length > 0 && (
                  <button
                    onClick={() => router.push("/cars")}
                    className="text-[10px] font-bold text-ink/55 underline underline-offset-2"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="mt-4">
                <p className="text-[11px] font-bold">Price Range</p>
                <p className="mt-1 text-[11px] text-ink/60">
                  RWF {(draft.min / 1_000_000).toFixed(0)}M –{" "}
                  {draft.max >= PRICE_MAX ? "100M+" : `${(draft.max / 1_000_000).toFixed(0)}M`}
                </p>
                <input
                  type="range"
                  min={0}
                  max={PRICE_MAX}
                  step={1_000_000}
                  value={draft.max}
                  onChange={(e) => setDraft({ ...draft, max: Number(e.target.value) })}
                  className="mt-3 w-full accent-black"
                  aria-label="Maximum price"
                />
              </div>

              <div className="mt-4 space-y-3">
                <label className="block text-[11px] font-bold">
                  Year
                  <GlassSelect
                    value={draft.year}
                    onChange={(v) => setDraft({ ...draft, year: v })}
                    ariaLabel="Year"
                    placeholder="Any Year"
                    options={YEAR_OPTIONS}
                    className={glassField}
                  />
                </label>
                <label className="block text-[11px] font-bold">
                  Fuel Type
                  <GlassSelect
                    value={draft.fuel}
                    onChange={(v) => setDraft({ ...draft, fuel: v })}
                    ariaLabel="Fuel type"
                    placeholder="Any Fuel"
                    options={FUEL_OPTIONS}
                    className={glassField}
                  />
                </label>
                <label className="block text-[11px] font-bold">
                  Location
                  <GlassSelect
                    value={draft.location}
                    onChange={(v) => setDraft({ ...draft, location: v })}
                    ariaLabel="Location"
                    placeholder="Any location"
                    options={LOCATION_OPTIONS}
                    className={glassField}
                  />
                </label>
              </div>

              <button
                onClick={applyDraft}
                className="mt-4 h-10 w-full rounded-full bg-ink text-[11.5px] font-bold text-white"
              >
                Apply Filters
              </button>

              <p className="mt-5 text-[11px] font-bold">Popular Filters</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {POPULAR_FILTERS.map((f) => (
                  <button
                    key={f.label}
                    onClick={() => apply(f.patch)}
                    className="rounded-full border border-ink/15 bg-white/60 px-2.5 py-1.5 text-[10.5px] font-medium transition hover:border-ink/40"
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </aside>

          <div className="min-w-0">
        {offline && (
          <p className="mt-3 rounded-full bg-white px-3 py-1.5 text-center text-[9.5px] text-ink/60">
            Showing showroom examples — the API is offline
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
            <p className="text-sm font-bold">No cars match your search</p>
            <p className="mt-1 text-[11.5px] text-ink/60">Try a different brand or clear the filters.</p>
            <Link href="/cars" className="mt-4 inline-block rounded-full border border-ink px-4 py-2 text-[11.5px] font-semibold">
              Clear filters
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
              <Link aria-label="Next page" href={pageHref(page + 1)} className="grid size-8 place-items-center rounded-full border border-ink/20 bg-white text-ink">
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
            <h2 className="text-[15px] font-extrabold">Save this search</h2>
            <p className="mt-1 text-[10.5px] text-ink/55">We&apos;ll notify you when a matching car is listed.</p>
            <input
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              maxLength={60}
              placeholder="Search name"
              className="mt-3 h-10 w-full rounded-full bg-[#F1F1F2] px-4 text-[11.5px] outline-none"
              aria-label="Saved search name"
            />
            <div className="mt-3 flex gap-2">
              <button onClick={() => setSaveOpen(false)} className="h-9 flex-1 rounded-full border border-ink/20 text-[11px] font-bold">
                Cancel
              </button>
              <button
                onClick={() => void saveSearch()}
                disabled={saveBusy || !saveName.trim()}
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-ink text-[11px] font-bold text-white disabled:opacity-50"
              >
                {saveBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Bell className="size-3.5" />} Save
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
              <h2 className="text-[17px] font-extrabold">Search Filters</h2>
              <button aria-label="Close filters" onClick={() => setSheet(false)} className="grid size-8 place-items-center rounded-full bg-black/5">
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-5">
              <p className="text-[12px] font-bold">Price Range</p>
              <p className="mt-1 text-[11px] text-ink/60">
                RWF {(draft.min / 1_000_000).toFixed(0)}M – {draft.max >= PRICE_MAX ? "100M+" : `${(draft.max / 1_000_000).toFixed(0)}M`}
              </p>
              <input
                type="range"
                min={0}
                max={PRICE_MAX}
                step={1_000_000}
                value={draft.max}
                onChange={(e) => setDraft({ ...draft, max: Number(e.target.value) })}
                className="mt-3 w-full accent-black"
                aria-label="Maximum price"
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="text-[11px] font-bold">
                Year
                <GlassSelect
                  value={draft.year}
                  onChange={(v) => setDraft({ ...draft, year: v })}
                  ariaLabel="Year"
                  placeholder="Any Year"
                  options={YEAR_OPTIONS}
                  className={glassField}

                />
              </label>
              <label className="text-[11px] font-bold">
                Fuel Type
                <GlassSelect
                  value={draft.fuel}
                  onChange={(v) => setDraft({ ...draft, fuel: v })}
                  ariaLabel="Fuel type"
                  placeholder="Any Fuel"
                  options={FUEL_OPTIONS}
                  className={glassField}

                />
              </label>
              <label className="text-[11px] font-bold">
                Location
                <GlassSelect
                  value={draft.location}
                  onChange={(v) => setDraft({ ...draft, location: v })}
                  ariaLabel="Location"
                  placeholder="Any location"
                  options={LOCATION_OPTIONS}
                  className={glassField}

                />
              </label>
              <div className="flex items-end">
                <button
                  onClick={applyDraft}
                  className="h-10 w-full rounded-full bg-ink text-[11.5px] font-bold text-white"
                >
                  Apply Filters
                </button>
              </div>
            </div>

            <p className="mt-6 text-[11px] font-bold">Popular Filters</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {POPULAR_FILTERS.map((f) => (
                <button
                  key={f.label}
                  onClick={() => apply(f.patch as Record<string, string>)}
                  className="rounded-full border border-ink/15 px-3 py-1.5 text-[11px] font-medium"
                >
                  {f.label}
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
