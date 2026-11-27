"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Bell, CarFront, ChevronDown, ChevronRight, LayoutGrid, List, Loader2, RefreshCw, Search, SlidersHorizontal, Tag, User, X } from "lucide-react";
import { CarCard } from "@/components/car-card";
import { Logo } from "@/components/logo";
import { api, isOffline } from "@/lib/api";
import { demoVehicles } from "@/lib/demo";
import { useAuth } from "@/lib/auth";
import type { Meta, Vehicle } from "@/lib/types";

const PRICE_MAX = 100_000_000;
const PAGE_SIZE = 6;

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

  const [cars, setCars] = useState<Vehicle[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [search, setSearch] = useState(q);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [sheet, setSheet] = useState(false);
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

  useEffect(() => {
    const saved = window.localStorage.getItem("cars-view");
    if (saved === "grid" || saved === "list") setView(saved);
  }, []);

  useEffect(() => {
    window.localStorage.setItem("cars-view", view);
  }, [view]);

  const load = useCallback(async () => {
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
      setCars(data);
      setMeta(m ?? null);
      setOffline(false);
      if (mine && !authLoading && !user && data.length === 0) router.replace("/login?redirect=/cars?mine=true");
    } catch (err) {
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
      setLoading(false);
    }
  }, [q, condition, fuel, year, location, transmission, bodyType, minPrice, maxPrice, mine, page, user, authLoading, router]);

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

  const pages = useMemo(() => meta?.totalPages ?? 1, [meta]);
  const startItem = cars.length ? (page - 1) * PAGE_SIZE + 1 : 0;
  const endItem = (page - 1) * PAGE_SIZE + cars.length;

  return (
    <main className="app-column relative bg-[#F4F4F5]">
      <section className="relative overflow-hidden bg-ink text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/hero-cars.jpg" alt="" className="absolute inset-0 h-full w-full object-cover object-[62%_center] opacity-90" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.85)_0%,rgba(0,0,0,0.35)_38%,rgba(0,0,0,0.78)_100%)]" />
        <div className="relative px-4 pb-7 pt-4">
          <div className="flex items-start justify-between">
            <Logo size="sm" />
            <div className="flex items-center gap-2 pt-0.5">
              <button aria-label="Search" onClick={() => document.getElementById("cars-search")?.focus()} className="grid size-9 place-items-center">
                <Search className="size-[21px]" strokeWidth={2} />
              </button>
              <Link href={user ? "/account" : "/login"} aria-label="Account" className="grid size-9 place-items-center overflow-hidden rounded-full bg-white text-ink">
                {user?.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <User className="size-5" strokeWidth={2.2} />
                )}
              </Link>
            </div>
          </div>

          <div className="mt-9">
            <h1 className="text-[38px] font-extrabold leading-none tracking-[-0.045em]">{mine ? "My Listings" : "All Cars"}</h1>
            <p className="mt-2 max-w-[175px] text-[14.5px] font-medium italic leading-[1.2]">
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

      <div className="px-3.5 pt-4">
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

        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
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
          <button className={chip(sheet)} onClick={() => setSheet(true)}>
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

        {offline && (
          <p className="mt-3 rounded-full bg-white px-3 py-1.5 text-center text-[9.5px] text-ink/60">
            Showing showroom examples — the API is offline
          </p>
        )}

        <div className="mt-3 flex items-center justify-end gap-1.5">
          <span className="mr-auto text-[10px] font-semibold uppercase tracking-wide text-ink/45">View</span>
          <button
            type="button"
            aria-label="Grid view"
            aria-pressed={view === "grid"}
            onClick={() => setView("grid")}
            className={`grid size-7 place-items-center rounded-full border transition ${
              view === "grid" ? "border-ink bg-ink text-white" : "border-ink/15 bg-white text-ink"
            }`}
          >
            <LayoutGrid className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label="Single column view"
            aria-pressed={view === "list"}
            onClick={() => setView("list")}
            className={`grid size-7 place-items-center rounded-full border transition ${
              view === "list" ? "border-ink bg-ink text-white" : "border-ink/15 bg-white text-ink"
            }`}
          >
            <List className="size-3.5" />
          </button>
        </div>

        {loading ? (
          <div className={`mt-3 grid gap-2.5 ${view === "grid" ? "grid-cols-2" : "grid-cols-1"}`}>
            {Array.from({ length: view === "grid" ? 4 : 2 }).map((_, i) => (
              <div key={i} className={`animate-pulse rounded-2xl bg-white ${view === "grid" ? "h-56" : "h-36"}`} />
            ))}
          </div>
        ) : cars.length ? (
          <div className={`mt-3 grid items-stretch gap-2.5 ${view === "grid" ? "grid-cols-2" : "grid-cols-1"}`}>
            {cars.map((c) => (
              <CarCard key={c.id} car={c} layout={view} />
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

        <div className="h-40" />
      </div>

      <div className="fixed bottom-[72px] left-1/2 z-30 w-full max-w-[460px] -translate-x-1/2 px-3.5">
        <div className="flex items-center justify-between gap-2 rounded-full border border-black/10 bg-white px-3.5 py-2 shadow-[0_6px_22px_rgba(0,0,0,0.12)]">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[10.5px] font-medium text-ink/70">
            <CarFront className="size-3.5" />
            Showing {startItem} – {endItem} of {meta?.total ?? 0} Cars
          </span>
          <div className="flex items-center gap-1">
            {Array.from({ length: Math.min(pages, 3) }, (_, i) => i + 1).map((n) => (
              <a
                key={n}
                href={`/cars?${new URLSearchParams({ ...Object.fromEntries(params.entries()), page: String(n) }).toString()}`}
                className={`grid size-6 place-items-center rounded-full text-[10.5px] font-semibold ${
                  page === n ? "bg-ink text-white" : "border border-ink/20 text-ink"
                }`}
              >
                {n}
              </a>
            ))}
            <a
              aria-label="Next page"
              href={`/cars?${new URLSearchParams({ ...Object.fromEntries(params.entries()), page: String(Math.min(page + 1, pages)) }).toString()}`}
              className="grid size-6 place-items-center rounded-full text-ink"
            >
              <ChevronRight className="size-4" />
            </a>
          </div>
        </div>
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
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50" onClick={() => setSheet(false)}>
          <div
            className="max-h-[85vh] w-full max-w-[460px] overflow-y-auto rounded-t-3xl bg-white p-5 pb-8"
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
                <select
                  value={draft.year}
                  onChange={(e) => setDraft({ ...draft, year: e.target.value })}
                  className="mt-1 h-10 w-full rounded-xl border border-black/10 bg-[#F5F5F6] px-3 text-[11.5px] font-medium outline-none"
                >
                  <option value="">Any Year</option>
                  {Array.from({ length: 10 }, (_, i) => new Date().getFullYear() - i).map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-[11px] font-bold">
                Fuel Type
                <select
                  value={draft.fuel}
                  onChange={(e) => setDraft({ ...draft, fuel: e.target.value })}
                  className="mt-1 h-10 w-full rounded-xl border border-black/10 bg-[#F5F5F6] px-3 text-[11.5px] font-medium outline-none"
                >
                  <option value="">Any Fuel</option>
                  {["Petrol", "Diesel", "Hybrid", "Electric"].map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-[11px] font-bold">
                Location
                <select
                  value={draft.location}
                  onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                  className="mt-1 h-10 w-full rounded-xl border border-black/10 bg-[#F5F5F6] px-3 text-[11.5px] font-medium outline-none"
                >
                  <option value="">Any location</option>
                  {["Kigali", "Huye", "Musanze", "Rubavu"].map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-end">
                <button
                  onClick={() =>
                    apply({
                      minPrice: draft.min ? String(draft.min) : undefined,
                      maxPrice: draft.max < PRICE_MAX ? String(draft.max) : undefined,
                      year: draft.year || undefined,
                      fuel: draft.fuel || undefined,
                      location: draft.location || undefined,
                    })
                  }
                  className="h-10 w-full rounded-full bg-ink text-[11.5px] font-bold text-white"
                >
                  Apply Filters
                </button>
              </div>
            </div>

            <p className="mt-6 text-[11px] font-bold">Popular Filters</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {([
                { label: "Automatic", patch: { transmission: "Automatic" } },
                { label: "Diesel", patch: { fuel: "Diesel" } },
                { label: "SUV", patch: { bodyType: "SUV" } },
                { label: "Used", patch: { condition: "used" } },
              ] as { label: string; patch: Record<string, string> }[]).map((f) => (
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
