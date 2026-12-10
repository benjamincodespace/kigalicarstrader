"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  CarFront,
  Handshake,
  Headphones,
  Leaf,
  MapPin,
  PlugZap,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { AnnouncementFeed } from "@/components/announcements";
import { CarCard } from "@/components/car-card";
import { FavoriteButton } from "@/components/favorite-button";
import { MoreFiltersPanel } from "@/components/more-filters";
import { SearchOverlay } from "@/components/search-overlay";
import { SellContactSheet } from "@/components/sell-contact-sheet";
import { CarCardSkeleton, FeaturedSkeleton } from "@/components/car-skeleton";
import { HomeFaqJsonLd } from "@/components/home-faq-jsonld";
import { TasteExtras } from "@/components/taste-extras";
import { cachedFeed, feedKey, prefetchSoon, prefetchVehicle, put } from "@/lib/prefetch";
import { Logo } from "@/components/logo";
import { api, isOffline } from "@/lib/api";
import { localDislikeIDs } from "@/lib/dislikes";
import { applyCarPreferences, CAR_ACTIONS_EVENT, hideMutedTopics } from "@/lib/car-actions";
import { recentlyViewed } from "@/lib/recently-viewed";
import { useCurrency } from "@/lib/currency";
import { useAuth } from "@/lib/auth";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { carName } from "@/lib/format";
import { recordImpressions } from "@/lib/profile";
import { rankKeepingSeen } from "@/lib/rank";
import { useSeenCards } from "@/lib/seen";
import {
  clearTaste,
  loadTaste,
  openTasteChooser,
  tasteSummary,
  tasteTier,
  TASTE_EVENT,
  type Taste,
} from "@/lib/taste";
import type { Vehicle } from "@/lib/types";

const categories: { key: MessageKey; icon: typeof CarFront; href: string }[] = [
  // The fuel tiles simply open the listing with that fuel applied, so they need
  // no page of their own: /cars already filters on the same values the filter
  // sheet offers (see lib/filters.ts).
  { key: "home.electric", icon: PlugZap, href: "/cars?fuel=Electric" },
  { key: "home.hybrid", icon: Leaf, href: "/cars?fuel=Hybrid" },
  { key: "home.newCars", icon: CarFront, href: "/cars?condition=new" },
  { key: "home.usedCars", icon: ShieldCheck, href: "/cars?condition=used" },
  { key: "home.moreFilters", icon: SlidersHorizontal, href: "/cars?filters=1" },
];

// The home quick actions. A minimum tile height and a label that wraps keep the
// row equal in every language, including the longer French, Kinyarwanda and
// Swahili names, on small Android phones and iPhones. min-w-0 stops a long word
// from widening its grid column, and the clamp keeps the label inside the tile
// from 320px up to 460px.
// A quick action sits on its own card so it reads as a button at a glance, with
// the icon on a soft chip, and the heading above the row says what to do with
// them. Nothing is fixed in width, so the row fits every phone down to 320px.
const quickTile =
  "flex min-h-[76px] min-w-0 touch-manipulation flex-col items-center justify-center gap-1.5 rounded-2xl bg-white px-0.5 py-2 text-ink shadow-[0_6px_18px_rgba(0,0,0,0.28)] transition hover:bg-white/95 active:scale-[0.97]";
const quickTileIcon = "size-[18px] shrink-0";
const quickTileChip =
  "grid size-[30px] shrink-0 place-items-center rounded-full bg-ink/[0.07] text-ink";
const quickTileLabel =
  "w-full break-words text-center text-[clamp(8.5px,2.4vw,10px)] font-bold leading-[1.12]";

// Small first batch so the home page paints quickly, then one batch per scroll.
const PAGE_SIZE = 4;

const trust: { key: MessageKey; icon: typeof ShieldCheck }[] = [
  { key: "home.trust1", icon: ShieldCheck },
  { key: "home.trust2", icon: Handshake },
  { key: "home.trust3", icon: Headphones },
  { key: "home.trust4", icon: MapPin },
];

export default function HomePage() {
  const { user } = useAuth();
  const { formatPrice } = useCurrency();
  const { t } = useI18n();
  const router = useRouter();
  // Coming back from a car page renders the feed from memory instead of
  // flashing the skeleton again; the fetch below still refreshes it.
  const [cars, setCars] = useState<Vehicle[]>(() => cachedFeed() ?? []);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(() => !cachedFeed());
  // The buyer's first-visit answers (new/used, fuels, price order). Read after
  // mount so the server render and the first client render agree, and watched
  // so changing them re-orders the feed without a reload.
  const [taste, setTaste] = useState<Taste | null>(null);
  const [tasteReady, setTasteReady] = useState(false);
  useEffect(() => {
    const sync = () => {
      setTaste(loadTaste());
      setPage(1);
      setTasteReady(true);
    };
    sync();
    window.addEventListener(TASTE_EVENT, sync);
    return () => window.removeEventListener(TASTE_EVENT, sync);
  }, []);
  const [offline, setOffline] = useState(false);
  // The feed as last rendered, so an arriving batch is merged with what is on
  // screen before the whole list is ordered again.
  const carsRef = useRef<Vehicle[]>(cars);
  useEffect(() => {
    carsRef.current = cars;
  }, [cars]);
  // Cards that have reached the screen are held in place when a later batch
  // lands, so only what is still below the fold gets re-ordered.
  const [feedRef, seen, markVisible] = useSeenCards();
  // Counted once per session, as a feed does: shown and not tapped is a signal.
  const impressed = useRef<Set<string>>(new Set());
  const [slide, setSlide] = useState(0);
  const [paused, setPaused] = useState(false);
  const [sellOpen, setSellOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  const isAdmin = user?.role === "admin";
  const [heroIdx, setHeroIdx] = useState(0);
  const reduceMotion = useReducedMotion();
  // Read after mount: the server render and the first client render agree.
  const [recent, setRecent] = useState<Vehicle[]>([]);
  useEffect(() => {
    setRecent(recentlyViewed().filter((car) => car.status === "active").slice(0, 8));
  }, []);

  // Cars the buyer already hid stay out of the feed, including after a reload.
  const [hidden, setHidden] = useState<string[]>([]);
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

  const sentinel = useRef<HTMLDivElement | null>(null);
  const canLoadMore = useRef(false);
  canLoadMore.current = hasMore && !loading;

  // Fetch one small batch at a time (no total count) so the first screen comes
  // back fast; the next batch starts only when the list end scrolls into view.
  useEffect(() => {
    // Wait for the saved answers so a returning buyer never sees the generic
    // newest list flash before the chosen cars replace it.
    if (!tasteReady) return;
    let active = true;
    setLoading(true);

    api
      .vehicles({ page, pageSize: PAGE_SIZE, sort: "newest", count: false })
      .then(({ data }) => {
        if (!active) return;
        // The batch is merged into the feed already on screen and the whole
        // list is ranked in one pass: ranking each batch on its own let a great
        // car from a later page sit below weaker cars from the first. The
        // answers never hide a car, and the cards already scrolled past keep
        // their places (see rankKeepingSeen).
        const known = page === 1 ? [] : carsRef.current;
        const merged = [...known, ...data.filter((car) => !known.some((row) => row.id === car.id))];
        let batch: Vehicle[];
        if (taste) {
          markVisible();
          batch = rankKeepingSeen(merged, taste, seen.current);
        }
        else if (page === 1) batch = applyCarPreferences(data);
        else {
          const ranked = applyCarPreferences(data);
          batch = [...known, ...ranked.filter((car) => !known.some((row) => row.id === car.id))];
        }
        if (page === 1 && batch.length) {
          if (!taste) put(feedKey, batch);
          prefetchSoon(batch.map((car) => car.id));
        }
        carsRef.current = batch;
        const fresh = batch.filter((car) => !impressed.current.has(car.id));
        if (fresh.length) {
          fresh.forEach((car) => impressed.current.add(car.id));
          recordImpressions(fresh.map((car) => car.id));
        }
        setCars(batch);
        setHasMore(data.length === PAGE_SIZE);
        setOffline(false);
      })
      .catch((err) => {
        if (!active) return;
        // One failure is enough. Asking again for the next page is what walked
        // the feed to page 164, 165, 166 when the API kept refusing, so the feed
        // stops here and the visitor keeps the cars already on screen.
        setHasMore(false);
        if (!isOffline(err)) return;
        // Nothing invented: the feed stays empty until the API answers.
        setCars((prev) => (page === 1 ? [] : prev));
        setOffline(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, taste, tasteReady, seen, markVisible]);

  useEffect(() => {
    const node = sentinel.current;
    if (!node) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && canLoadMore.current) setPage((p) => p + 1);
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(node);
    return () => io.disconnect();
  }, []);

  // A short list may leave the sentinel on screen, where no new intersection
  // fires; keep filling until the page is taller than the viewport.
  useEffect(() => {
    if (loading || !hasMore) return;
    const node = sentinel.current;
    if (node && node.getBoundingClientRect().top < window.innerHeight + 600) {
      setPage((p) => p + 1);
    }
  }, [loading, hasMore, cars.length]);

  // The API sorts promoted listings first; prefer an explicit featured flag
  // and fall back to the first result instead of hard-coding one model.
  // The car sheet stores its choices locally; this keeps the feed in sync the
  // moment one is picked, without reloading the page.
  const [prefsVersion, setPrefsVersion] = useState(0);
  useEffect(() => {
    const sync = () => setPrefsVersion((value) => value + 1);
    window.addEventListener(CAR_ACTIONS_EVENT, sync);
    return () => window.removeEventListener(CAR_ACTIONS_EVENT, sync);
  }, []);

  // The order is already ranked batch by batch as it arrives; this only drops
  // hidden and muted cars, so nothing already on screen changes place.
  const visible = useMemo(() => {
    const shown = cars.filter((c) => !hidden.includes(c.id));
    const preferred = hideMutedTopics(shown);
    return preferred.length ? preferred : shown;
  }, [cars, hidden, prefsVersion]);
  // Cars hidden on this device stay out of the rail too, so a dismissed car
  // cannot come back through "recently viewed". Signed-out buyers keep their
  // hides in localStorage only, hence the second check.
  const recentVisible = useMemo(() => {
    const local = localDislikeIDs();
    return recent.filter((car) => !hidden.includes(car.id) && !local.includes(car.id));
  }, [recent, hidden]);

  const available = visible.filter((c) => c.status === "active");
  // The showcase is the affordable band only (up to 10M RWF); when nothing
  // in that range exists the whole section is hidden.
  const affordable = available.filter((c) => c.priceRwf > 0 && c.priceRwf <= 10_000_000);

  const dropCard = (id: string) => {
    setCars((prev) => prev.filter((c) => c.id !== id));
    setHidden((prev) => [...prev, id]);
  };

  // Affordable slot cycles through those listings so the first screen stays fresh.
  const lead = affordable.find((c) => c.featured) ?? affordable[0];
  const showcase = (lead ? [lead, ...affordable.filter((c) => c.id !== lead.id)] : []).slice(0, 5);
  const current = showcase.length ? showcase[slide % showcase.length] : undefined;

  useEffect(() => {
    if (paused || showcase.length < 2) return;
    const id = window.setInterval(() => setSlide((s) => (s + 1) % showcase.length), 4500);
    return () => window.clearInterval(id);
  }, [paused, showcase.length]);

  // Hero backdrop cycles between the night shot and the newest showroom photos.
  const heroPhotos = cars
    .map((c) => c.images[0]?.url)
    .filter((url): url is string => Boolean(url))
    .slice(0, 3);
  const heroSlides = ["/images/hero-home.jpg", ...heroPhotos];
  const hero = heroSlides[heroIdx % heroSlides.length];

  useEffect(() => {
    if (heroSlides.length < 2) return;
    const id = window.setInterval(() => setHeroIdx((i) => (i + 1) % heroSlides.length), 6000);
    return () => window.clearInterval(id);
  }, [heroSlides.length]);

  return (
    <main className="app-column-dark relative text-white">
      <HomeFaqJsonLd />
      <section className="relative overflow-hidden md:min-h-[560px] md:flex md:items-center">
        <AnimatePresence initial={false}>
          <motion.img
            key={hero}
            src={hero}
            alt={t("home.heroAlt")}
            initial={reduceMotion ? false : { opacity: 0, scale: 1.12 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ opacity: { duration: 1.4, ease: "easeInOut" }, scale: { duration: 6.5, ease: "linear" } }}
            className="absolute inset-0 h-full w-full object-cover object-[66%_center]"
          />
        </AnimatePresence>
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.98)_0%,rgba(0,0,0,0.92)_34%,rgba(0,0,0,0.35)_66%,rgba(0,0,0,0.05)_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-ink to-transparent" />

        <div className="relative w-full px-5 pb-7 pt-5 md:px-10 md:pb-14 md:pt-8 lg:px-12">
          <div className="flex items-start justify-between">
            <Logo />
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                aria-label={t("home.searchAria")}
                onClick={openSearch}
                className="grid size-11 place-items-center rounded-full bg-black/45 text-white backdrop-blur-md transition active:scale-90"
              >
                <Search className="size-5" strokeWidth={2.2} />
              </button>
              <a
                href="https://blobewebsite.blobeinc.workers.dev"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Blobe Inc"
                className="grid size-11 place-items-center overflow-hidden rounded-full bg-black transition active:scale-95"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/blobe-logo.jpg" alt="Blobe Inc" width={44} height={44} className="size-full object-cover" />
              </a>
            </div>
          </div>

          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="mt-8 md:mt-14">
            <h1 className="text-[41px] font-extrabold leading-[0.93] tracking-[-0.045em] md:text-[64px] lg:text-[72px]">
              {t("home.hero1")}
              <br />
              {t("home.hero2")}
            </h1>
            <p className="mt-3 max-w-[190px] text-[16px] font-medium italic leading-[1.15] md:mt-5 md:max-w-[300px] md:text-[20px]">
              {t("home.tagline1")}
              <br />
              {t("home.tagline2")}
              <svg viewBox="0 0 90 8" className="mt-1.5 h-2 w-24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                <path d="M2 6c22-4 48-5 86-2" strokeLinecap="round" />
              </svg>
            </p>
            <Link
              href="/cars"
              className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-[13px] font-bold text-ink transition hover:bg-white/90 md:mt-7 md:h-12 md:px-7 md:text-[14px]"
            >
              {t("home.browse")} <ArrowRight className="size-4" strokeWidth={2.4} />
            </Link>
            <div className="mt-5 flex items-center justify-center gap-1.5">
              {heroSlides.map((src, i) => (
                <button
                  key={src + i}
                  type="button"
                  aria-label={t("home.showImage", { n: i + 1 })}
                  aria-current={i === heroIdx % heroSlides.length}
                  onClick={() => setHeroIdx(i)}
                  className={`h-1.5 rounded-full transition-all duration-500 ${
                    i === heroIdx % heroSlides.length ? "w-4 bg-white" : "w-1.5 bg-white/35"
                  }`}
                />
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* Everything below the hero lines up with the Affordable Cars block: 1px
          from the left edge on desktop, so the page reads as one column. */}
      <div className="px-4 pt-1 md:px-10 md:pt-2 lg:pl-px lg:pr-12">
        {/* Phone stacks the search over the shortcuts; from md they share one
            row, the field kept narrow on the left and the shortcuts beside it. */}
        <div className="md:flex md:items-start md:gap-6 lg:gap-8">
          <form action="/cars" className="flex items-center gap-2 rounded-full bg-white p-1.5 pl-4 text-ink shadow-[0_8px_24px_rgba(0,0,0,0.35)] md:mt-5 md:w-[300px] md:flex-none md:p-2 md:pl-5 lg:w-[400px]">
            <Search className="size-5 shrink-0 text-ink/70" strokeWidth={2.4} />
            <input
              name="q"
              aria-label={t("home.searchAria")}
              placeholder={t("home.searchPlaceholder")}
              maxLength={60}
              className="min-w-0 flex-1 bg-transparent py-2 text-[13.5px] outline-none placeholder:text-ink/55"
            />
            <button type="submit" aria-label={t("home.search")} className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-white">
              <SlidersHorizontal className="size-4" strokeWidth={2} />
            </button>
          </form>

          <div className="md:min-w-0 md:flex-1">
            <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.16em] text-white/60 md:mt-0">
              {t("home.chooseCategory")}
            </p>
            <div className="mt-2 grid grid-cols-5 items-stretch gap-1.5 md:grid-cols-[repeat(5,64px)] md:gap-2 lg:grid-cols-[repeat(5,92px)]">
              {categories.map((c) => {
                const Icon = c.icon;
                return (
                  <Link key={c.key} href={c.href} className={quickTile}>
                    <span className={quickTileChip}>
                      <Icon className={quickTileIcon} strokeWidth={2.1} />
                    </span>
                    <span className={`${quickTileLabel} md:text-[9.5px] lg:text-[10.5px]`}>{t(c.key)}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {offline && (
        <p className="mx-auto mt-4 w-fit max-w-[calc(100%-2rem)] rounded-full bg-white/10 px-3 py-1.5 text-center text-[9.5px] text-white/70 md:text-[10.5px]">
          {t("home.offline")}
        </p>
      )}

      {/* The administrator's posts: text, or text with a photo. */}
      <AnnouncementFeed />

      {!taste && (showcase.length > 0 || loading) && (
      <section className="mt-6 md:mt-10">
          <div className="flex items-end justify-between px-4 md:px-10 lg:pl-px lg:pr-12">
            <h2 className="flex items-center gap-2 text-[18px] font-extrabold tracking-[-0.02em] md:text-[21px] lg:text-[23px]">
              <span className="h-4 w-[3px] rounded-full bg-white md:h-5" />
              {t("home.affordable")}
            </h2>
            <Link href="/cars?maxPrice=10000000" className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-white/90 md:text-[12.5px]">
              {t("home.seeAll")} <ArrowRight className="size-3.5" />
            </Link>
          </div>

          {current ? (
          <Link
            href={`/cars/${current.id}`}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") setPaused(true);
              void prefetchVehicle(current.id);
            }}
            onPointerDown={() => void prefetchVehicle(current.id)}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") setPaused(false);
            }}
            className="mt-3 flex overflow-hidden rounded-2xl bg-white text-ink max-md:gap-0 max-md:p-0 md:mx-10 md:mt-4 md:min-h-[240px] md:rounded-2xl lg:ml-px lg:mr-12 lg:min-h-[300px]"
          >
            {/* On phones the photo runs edge to edge in the card, so it fills
                the full height beside the details; desktop keeps the fixed box. */}
            <div className="relative w-[52%] shrink-0 overflow-hidden bg-muted md:w-[48%] lg:w-[46%]">
              <div className="absolute inset-0 overflow-hidden bg-muted">
                <AnimatePresence initial={false}>
                  <motion.img
                    key={current.id}
                    src={current.images[0]?.url}
                    alt={carName(current.make, current.model)}
                    initial={reduceMotion ? false : { opacity: 0, scale: 1.08 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                </AnimatePresence>
              </div>
              <div className="absolute inset-x-0 bottom-2 z-10 flex items-center justify-center gap-1.5 md:bottom-3">
                {showcase.map((car, i) => (
                  <button
                    key={car.id}
                    type="button"
                    aria-label={t("home.showCar", { car: carName(car.make, car.model) })}
                    aria-current={i === slide % showcase.length}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSlide(i);
                    }}
                    className={`h-1.5 rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.45)] transition-all duration-500 ${
                      i === slide % showcase.length ? "w-4 bg-white" : "w-1.5 bg-white/55"
                    }`}
                  />
                ))}
              </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col py-0.5 max-md:py-3 max-md:pl-3 max-md:pr-3 md:py-5 md:pl-6 md:pr-5 lg:py-6 lg:pl-8 lg:pr-6">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={current.id}
                  initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduceMotion ? undefined : { opacity: 0, y: -10 }}
                  transition={{ duration: 0.35, ease: "easeOut" }}
                  className="flex h-full flex-col"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="truncate text-[17px] font-extrabold tracking-[-0.02em] md:text-[21px] lg:text-[25px]">
                      {carName(current.make, current.model)}
                    </h3>
                    <FavoriteButton
                      car={current}
                      className="shrink-0 text-ink/75"
                      iconClassName="size-5 md:size-6"
                    />
                  </div>
                  <p className="mt-0.5 truncate text-[11.5px] text-ink/60 md:mt-1 md:text-[12.5px] lg:text-[13.5px]">
                    {[current.year, current.transmission, current.fuel].filter(Boolean).join(" • ")}
                  </p>
                  <p className="mt-2 text-[15.5px] font-extrabold tracking-[-0.02em] md:text-[18px] lg:text-[22px]">
                    {formatPrice(current.priceRwf)}
                  </p>
                  <span className="mt-auto inline-flex h-8 items-center justify-center gap-1 rounded-full bg-ink text-[11px] font-semibold text-white md:h-10 md:text-[12px] lg:h-11 lg:self-start lg:px-6 lg:text-[12.5px]">
                    {t("home.viewDetails")} <ArrowRight className="size-3.5 md:size-4" />
                  </span>
                </motion.div>
              </AnimatePresence>
            </div>
          </Link>
          ) : (
            <FeaturedSkeleton />
          )}
      </section>
      )}

      {recentVisible.length > 0 && (
        <section className="mt-7 md:mt-10">
          <div className="flex items-end justify-between px-4 md:px-10 lg:pl-px lg:pr-12">
            <h2 className="flex items-center gap-2 text-[18px] font-extrabold tracking-[-0.02em] md:text-[21px] lg:text-[23px]">
              <span className="h-4 w-[3px] rounded-full bg-white md:h-5" />
              {t("home.recentlyViewed")}
            </h2>
          </div>
          <div className="mt-3 flex snap-x gap-3 overflow-x-auto px-4 pb-1 no-scrollbar md:mt-4 md:gap-4 md:px-10 lg:pl-px lg:pr-12">
            {recentVisible.map((car) => (
              <div key={car.id} className="w-[190px] shrink-0 snap-start md:w-[230px]">
                <CarCard
                  car={car}
                  onRemove={(id) => setRecent((prev) => prev.filter((row) => row.id !== id))}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mt-7 md:mt-10 md:grid md:grid-cols-[290px_minmax(0,1fr)] md:gap-6 md:pl-10 md:pr-10 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-8 lg:pl-px lg:pr-12 2xl:grid-cols-[320px_minmax(0,1fr)]">
        {/* Frosted filter card pinned beside the feed on desktop and tablets;
            phones keep the bottom sheet. */}
        <aside className="hidden md:block">
          <div className="sticky top-24">
          <MoreFiltersPanel
            onApply={(patch) => {
              const qs = new URLSearchParams();
              Object.entries(patch).forEach(([key, value]) => {
                if (value) qs.set(key, value);
              });
              router.push(`/cars${qs.size ? `?${qs}` : ""}`);
            }}
          />
          </div>
        </aside>
        <section className="min-w-0">
        <div className="flex items-end justify-between px-4 md:px-0">
          <h2 className="flex items-center gap-2 text-[18px] font-extrabold tracking-[-0.02em] md:text-[21px] lg:text-[23px]">
            <span className="h-4 w-[3px] rounded-full bg-white md:h-5" />
            {taste
              ? t(
                  tasteTier(taste) === "premium"
                    ? "taste.pickedPremium"
                    : tasteTier(taste) === "value"
                      ? "taste.pickedValue"
                      : "taste.picked",
                )
              : t("home.available")}
          </h2>
          <Link href="/cars" className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-white/90 md:text-[12.5px]">
            {t("home.seeAll")} <ArrowRight className="size-3.5" />
          </Link>
        </div>
        {taste && (
          <div className="mt-2 flex flex-wrap items-center gap-2 px-4 md:px-0">
            <span className="min-w-0 truncate rounded-full bg-white/10 px-3 py-1.5 text-[10.5px] font-semibold text-white/85">
              {tasteSummary(taste, t)}
            </span>
            <button
              type="button"
              onClick={openTasteChooser}
              className="rounded-full border border-white/25 px-3 py-1.5 text-[10.5px] font-bold text-white transition active:scale-95"
            >
              {t("taste.change")}
            </button>
            <button
              type="button"
              onClick={() => clearTaste()}
              aria-label={t("taste.clear")}
              className="grid size-7 place-items-center rounded-full bg-white/10 text-white/70 transition active:scale-90"
            >
              <X className="size-3.5" strokeWidth={2.4} />
            </button>
          </div>
        )}

        <div ref={feedRef} className="mt-3 grid grid-cols-1 gap-3 px-4 md:mt-4 md:grid-cols-2 md:gap-4 md:px-0 xl:grid-cols-3">
          {available.map((car) => (
            <CarCard key={car.id} car={car} wide showDescription showOptions onRemove={dropCard} />
          ))}
          {loading &&
            (cars.length === 0 ? [0, 1, 2] : [0]).map((i) => (
              <CarCardSkeleton key={`skeleton-${i}`} wide light />
            ))}
          <div ref={sentinel} aria-hidden className="h-1" />
        </div>

        {/* The buyer's picks have run out: keep the page useful with cars that
            come close to what they asked for. */}
        {taste && !loading && !hasMore && (
          <div className="px-4 pt-1 md:px-0">
            <TasteExtras excludeIds={cars.map((car) => car.id)} variant="home" />
          </div>
        )}

        {/* Kept inside the results column so the sticky filter panel stays
            pinned all the way to the bottom of the page. */}
        <section className="mt-7 px-4 md:mt-10 md:px-0">
          <h2 className="flex items-center gap-2 text-[16px] font-extrabold leading-tight tracking-[-0.02em] md:text-[18px] lg:text-[20px]">
            <span className="h-4 w-[3px] rounded-full bg-white md:h-5" />
            {t("home.whyChoose")}
          </h2>
          <div className="mt-5 grid grid-cols-4 md:mt-6 md:gap-6">
            {trust.map((item, i) => {
              const Icon = item.icon;
              return (
                <div key={item.key} className={`flex flex-col items-center gap-2 text-center ${i > 0 ? "border-l border-white/15" : ""}`}>
                  <Icon className="size-6 md:size-7" strokeWidth={1.7} />
                  <span className="whitespace-pre-line text-[10px] font-semibold leading-tight text-white/90 md:text-[11px] lg:text-[12.5px]">
                    {t(item.key)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="px-4 pb-28 pt-6 md:px-0 md:pb-32">
          <div className="flex items-center gap-3 rounded-2xl border border-white/70 bg-[#101010] px-3.5 py-3.5 shadow-[0_0_28px_rgba(255,255,255,0.10)] md:gap-4 md:px-5 md:py-4">
            <Handshake className="size-9 shrink-0 md:size-10" strokeWidth={1.6} />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-extrabold leading-tight md:text-[16px]">{t("home.sellTitle")}</p>
              <p className="mt-0.5 truncate text-[10.5px] text-white/65 md:text-[12px]">{t("home.sellSubtitle")}</p>
            </div>
            {isAdmin ? (
              <Link href="/sell" className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-white px-3 text-[10.5px] font-bold text-ink md:h-9 md:px-4 md:text-[11.5px]">
                {t("home.postCar")} <ArrowRight className="size-3" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setSellOpen(true)}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-white px-3 text-[10.5px] font-bold text-ink md:h-9 md:px-4 md:text-[11.5px]"
              >
                {t("home.postCar")} <ArrowRight className="size-3" />
              </button>
            )}
          </div>
        </section>
        </section>
      </div>

      <SellContactSheet open={sellOpen} onClose={() => setSellOpen(false)} />

      <SearchOverlay
        open={searchOpen}
        onOpen={openSearch}
        onClose={() => setSearchOpen(false)}
        onSubmit={(value) => {
          router.push(value ? `/cars?q=${encodeURIComponent(value)}` : "/cars");
        }}
      />
    </main>
  );
}
