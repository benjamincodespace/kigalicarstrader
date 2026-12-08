"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowUpDown, Bell, CarFront, ChevronDown, Loader2, RefreshCw, Search, SlidersHorizontal, Sparkles, Tag, User, X } from "lucide-react";
import { CarCard } from "@/components/car-card";
import { CarCardSkeleton } from "@/components/car-skeleton";
import { TasteExtras } from "@/components/taste-extras";
import { GlassSelect } from "@/components/glass-select";
import { MoreFiltersPanel } from "@/components/more-filters";
import { SearchOverlay } from "@/components/search-overlay";
import { Logo } from "@/components/logo";
import { api, isOffline } from "@/lib/api";
import { localDislikeIDs } from "@/lib/dislikes";
import { applyCarPreferences, CAR_ACTIONS_EVENT, hideMutedTopics } from "@/lib/car-actions";
import { cachedList, listKey, prefetchSoon, put } from "@/lib/prefetch";
import { FUEL_OPTIONS, LOCATION_OPTIONS, POPULAR_FILTERS, PRICE_MAX, YEAR_OPTIONS, glassField } from "@/lib/filters";
import { useCurrency } from "@/lib/currency";
import { useAuth } from "@/lib/auth";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { loadTaste, openTasteChooser, tasteSummary, TASTE_EVENT, type Taste } from "@/lib/taste";
import { recordImpressions } from "@/lib/profile";
import { rankKeepingSeen } from "@/lib/rank";
import { useSeenCards } from "@/lib/seen";
import type { Vehicle } from "@/lib/types";

// One batch per request, all batches on one page. Small enough that the API
// answers fast while the first screen paints, and each next batch is fetched
// only after the previous one arrived, so a fast scroll never floods it.
const PAGE_SIZE = 12;

// Newest is the browsing default; the other orders map straight onto the API's
// own sorts, so a chosen order never depends on the on-device ranking.
const SORT_OPTIONS = ["newest", "price_asc", "price_desc", "views"] as const;
type Sort = (typeof SORT_OPTIONS)[number];

const SORT_LABELS: Record<Sort, MessageKey> = {
  newest: "cars.sortNewest",
  price_asc: "cars.sortPriceLow",
  price_desc: "cars.sortPriceHigh",
  views: "cars.sortViews",
};

type Listing = {
  key: string;
  page: number;
  cars: Vehicle[];
  hasMore: boolean;
  loading: boolean;
};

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
  // Set by the first-visit wizard: this list is the buyer's own picks, so the
  // end of it offers more cars instead of a dead "all cars loaded" line.
  const recommended = params.get("recommended") === "1";
  // The order lives in the URL like every other filter, so a shared or
  // bookmarked search opens in the same order.
  const requestedSort = params.get("sort") ?? "";
  const sort: Sort = (SORT_OPTIONS as readonly string[]).includes(requestedSort)
    ? (requestedSort as Sort)
    : "newest";
  // The key leaves out paging and the "open the filter sheet" flag: one search
  // owns one growing list, however far the buyer has scrolled.
  const listParams = new URLSearchParams(params.toString());
  listParams.delete("page");
  listParams.delete("filters");
  const cacheKey = listKey(listParams.toString());

  // Reopening this exact search (back from a car, the bottom dock) paints the
  // results already in memory while the fresh first batch runs underneath.
  const [listing, setListing] = useState<Listing>(() => {
    const cached = cachedList(cacheKey);
    return { key: cacheKey, page: 1, cars: cached?.cars ?? [], hasMore: true, loading: !cached };
  });

  // New filters start a fresh list at page 1 before the fetch below runs, so
  // the previous search never shows through the new one.
  if (listing.key !== cacheKey) {
    const cached = cachedList(cacheKey);
    setListing({ key: cacheKey, page: 1, cars: cached?.cars ?? [], hasMore: true, loading: !cached });
  }

  // The list as last rendered, so an arriving batch is merged with what is on
  // screen before the whole list is ordered again.
  const loadedRef = useRef<Vehicle[]>(listing.cars);
  useEffect(() => {
    loadedRef.current = listing.cars;
  }, [listing.cars]);
  // The results grid: the cards that reached it are held in place when a later
  // batch lands, so only what is still below the fold gets re-ordered.
  const [resultsRef, seen, markVisible] = useSeenCards();
  // Every listing that reaches this session is counted once as an impression;
  // showing the same car again and again without a tap is a real negative.
  const impressed = useRef<Set<string>>(new Set());

  const [hidden, setHidden] = useState<string[]>([]);
  const [offline, setOffline] = useState(false);
  // The saved answers, for the "Picked for you" strip above the results.
  const [taste, setTaste] = useState<Taste | null>(null);
  useEffect(() => {
    const sync = () => setTaste(loadTaste());
    sync();
    window.addEventListener(TASTE_EVENT, sync);
    return () => window.removeEventListener(TASTE_EVENT, sync);
  }, []);
  const [search, setSearch] = useState(q);
  // "More Filters" on the home screen lands here with the filter sheet open.
  const [sheet, setSheet] = useState(params.get("filters") === "1");
  // The header icon opens the animated search panel instead of only focusing
  // the field further down the page, which looked like a dead button on desktop.
  const [searchOpen, setSearchOpen] = useState(false);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  const [priceOpen, setPriceOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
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
    setListing((prev) => ({ ...prev, cars: prev.cars.filter((c) => c.id !== id) }));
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

  // Only the newest request may write to state: fast filter changes leave
  // earlier responses in flight, and an older one must never overwrite the
  // list the buyer is looking at now.
  const requestRef = useRef(0);
  // One batch in flight at a time: the next page is requested only once the
  // previous has arrived, so scrolling quickly cannot flood the API.
  const canLoadMore = useRef(false);
  canLoadMore.current = listing.hasMore && !listing.loading;
  // Set before the first await, so a second scroll event in the same tick
  // cannot queue another page on top of the one just requested.
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    const request = ++requestRef.current;
    const { key, page } = listing;
    inFlight.current = true;
    setListing((prev) => (prev.key === key ? { ...prev, loading: true } : prev));
    api
      .vehicles({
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
        sort,
      })
      .then(({ data }) => {
        if (!active || request !== requestRef.current) return;
        // The latest batch is merged into the list already on screen, and the
        // whole list is ordered in one pass: ranking each batch by itself left a
        // great car on a later page below weaker cars from the first. An
        // explicit sort keeps the API order, and the cards the buyer has already
        // scrolled past keep their places (see rankKeepingSeen). Nothing is
        // filtered out by the answers: with "newest" (the order the wizard lands
        // on) the cars that match them lead and the rest follow by how near they
        // come.
        const known = page === 1 ? [] : loadedRef.current;
        const merged = [...known, ...data.filter((car) => !known.some((row) => row.id === car.id))];
        let cars = merged;
        if (sort === "newest") {
          if (taste) {
            markVisible();
            cars = rankKeepingSeen(merged, taste, seen.current);
          }
          else if (page === 1) cars = applyCarPreferences(data);
          else {
            const ranked = applyCarPreferences(data);
            cars = [...known, ...ranked.filter((car) => !known.some((row) => row.id === car.id))];
          }
        }
        if (page === 1) {
          put(cacheKey, { cars, meta: null });
          prefetchSoon(cars.map((car) => car.id));
        }
        loadedRef.current = cars;
        const fresh = cars.filter((car) => !impressed.current.has(car.id));
        if (fresh.length) {
          fresh.forEach((car) => impressed.current.add(car.id));
          recordImpressions(fresh.map((car) => car.id));
        }
        setListing((prev) =>
          prev.key === key ? { ...prev, cars, hasMore: data.length === PAGE_SIZE, loading: false } : prev,
        );
        setOffline(false);
      })
      .catch((err) => {
        if (!active || request !== requestRef.current) return;
        if (!isOffline(err)) {
          setListing((prev) => (prev.key === key ? { ...prev, loading: false } : prev));
          return;
        }
        // Nothing invented: the list stays empty until the API answers.
        setListing((prev) => {
          if (prev.key !== key) return prev;
          return {
            ...prev,
            cars: page === 1 ? [] : prev.cars,
            hasMore: false,
            loading: false,
          };
        });
        setOffline(true);
      })
      .finally(() => {
        if (request === requestRef.current) inFlight.current = false;
      });
    return () => {
      active = false;
    };
  }, [listing.key, listing.page, q, condition, fuel, year, location, transmission, bodyType, minPrice, maxPrice, mine, sort, cacheKey, taste, seen, markVisible]);

  const sentinel = useRef<HTMLDivElement | null>(null);

  // Pull the next batch in well before the end is on screen, so the cards are
  // usually already there by the time the buyer scrolls to them.
  useEffect(() => {
    const node = sentinel.current;
    if (!node) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && canLoadMore.current && !inFlight.current) {
          setListing((prev) => ({ ...prev, page: prev.page + 1 }));
        }
      },
      { rootMargin: "1200px 0px" },
    );
    io.observe(node);
    return () => io.disconnect();
  }, []);

  // A very fast scroll can leave the end on screen without a fresh
  // intersection event firing; keep filling until it is out of view. Still one
  // batch at a time, because loading blocks the next step.
  useEffect(() => {
    if (inFlight.current || listing.loading || !listing.hasMore) return;
    const node = sentinel.current;
    if (node && node.getBoundingClientRect().top < window.innerHeight + 1200) {
      setListing((prev) => ({ ...prev, page: prev.page + 1 }));
    }
  }, [listing.loading, listing.hasMore, listing.page, listing.cars.length]);

  const apply = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params.toString());
    Object.entries(patch).forEach(([k, v]) => {
      if (v === undefined || v === "") next.delete(k);
      else next.set(k, v);
    });
    next.delete("page");
    setSheet(false);
    setPriceOpen(false);
    setSortOpen(false);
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
    // The order is part of the search: reopening it must not fall back to
    // newest. Newest is the default, so it is left out of the stored params.
    if (sort !== "newest") payload.sort = sort;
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

  // Same model and mute/"see less" rules as home. If muting would empty an
  // explicit search, keep the matching cars instead of showing "no match".
  const visible = useMemo(() => {
    const shown = listing.cars.filter((c) => !hidden.includes(c.id));
    const preferred = hideMutedTopics(shown);
    return preferred.length ? preferred : shown;
  }, [listing.cars, hidden, prefsVersion]);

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
              <button
                type="button"
                aria-label={t("cars.search")}
                onClick={openSearch}
                className="grid size-9 place-items-center transition active:scale-90"
              >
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

      {/* Matches the home page: the listing content starts 1px from the left
          edge on desktop instead of sitting in a centred column. */}
      <div className="px-3.5 pt-4 md:pl-8 md:pr-8 md:pt-6 lg:pl-px lg:pr-10">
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
          <button className={chip(sort !== "newest")} onClick={() => setSortOpen((v) => !v)}>
            <ArrowUpDown className="size-3.5" /> {t("cars.sort")} <ChevronDown className="size-3" />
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

        {sortOpen && (
          <div className="mt-2 rounded-2xl border border-black/10 bg-white p-2 shadow-[0_10px_30px_rgba(0,0,0,0.08)]">
            {SORT_OPTIONS.map((option) => (
              <button
                key={option}
                onClick={() => {
                  setSortOpen(false);
                  apply({ sort: option === "newest" ? undefined : option });
                }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[12px] font-medium hover:bg-black/5"
              >
                {t(SORT_LABELS[option])}
                {sort === option && <span className="size-1.5 rounded-full bg-ink" />}
              </button>
            ))}
          </div>
        )}

        <div className="md:grid md:grid-cols-[290px_minmax(0,1fr)] md:gap-6 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-8 2xl:grid-cols-[320px_minmax(0,1fr)]">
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
        {recommended && taste && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-ink/10 bg-white px-3 py-2">
            <Sparkles className="size-4 shrink-0 text-ink/70" strokeWidth={2} />
            <span className="min-w-0 flex-1 truncate text-[10.5px] font-semibold text-ink/70">
              {tasteSummary(taste, t)}
            </span>
            <button
              type="button"
              onClick={openTasteChooser}
              className="shrink-0 rounded-full border border-ink/20 px-3 py-1 text-[10.5px] font-bold text-ink"
            >
              {t("taste.change")}
            </button>
            <Link href="/cars" className="shrink-0 rounded-full bg-ink px-3 py-1 text-[10.5px] font-bold text-white">
              {t("cars.all")}
            </Link>
          </div>
        )}

        {offline && (
          <p className="mt-3 rounded-full bg-white px-3 py-1.5 text-center text-[9.5px] text-ink/60">
            {t("cars.offline")}
          </p>
        )}

        {listing.loading && visible.length === 0 ? (
          <div className="mt-3 grid grid-cols-2 gap-2.5 md:mt-5 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <CarCardSkeleton key={i} light />
            ))}
          </div>
        ) : visible.length ? (
          <div ref={resultsRef} className="mt-3 grid grid-cols-2 gap-2.5 md:mt-5 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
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

          {/* The end of the list pulls the next batch in by itself. */}
          <div ref={sentinel} aria-hidden className="h-1" />
          {listing.loading && visible.length > 0 && (
            <div className="mt-4 grid grid-cols-2 gap-2.5 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
              {Array.from({ length: 2 }).map((_, i) => (
                <CarCardSkeleton key={`more-${i}`} light />
              ))}
            </div>
          )}
          {!listing.hasMore && visible.length > 0 && !recommended && (
            <p className="mt-4 text-center text-[10.5px] font-medium text-ink/40">All cars loaded</p>
          )}
          {/* The picks have run out: offer cars that come close to them. */}
          {recommended && !listing.loading && !listing.hasMore && (
            <TasteExtras excludeIds={visible.map((car) => car.id)} variant="list" />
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

      <SearchOverlay
        open={searchOpen}
        initialQuery={search}
        onOpen={openSearch}
        onClose={() => setSearchOpen(false)}
        onSubmit={(value) => {
          setSearch(value);
          apply({ q: value || undefined });
        }}
      />
    </main>
  );
}

export default function CarsPage() {
  return (
    <Suspense
      fallback={
        <main className="app-column bg-[#F4F4F5] px-3.5 pt-4 md:pl-8 md:pr-8 md:pt-6 lg:pl-px lg:pr-10">
          <div className="mt-3 grid grid-cols-2 gap-2.5 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <CarCardSkeleton key={i} light />
            ))}
          </div>
        </main>
      }
    >
      <CarsView />
    </Suspense>
  );
}
