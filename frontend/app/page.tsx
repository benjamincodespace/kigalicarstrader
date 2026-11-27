"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Bell,
  CarFront,
  Handshake,
  Headphones,
  Heart,
  MapPin,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Tag,
  User,
} from "lucide-react";
import { CarCard } from "@/components/car-card";
import { Logo } from "@/components/logo";
import { api, isOffline } from "@/lib/api";
import { demoVehicles } from "@/lib/demo";
import { formatRwf } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import type { Vehicle } from "@/lib/types";

const categories = [
  { label: "New Cars", icon: CarFront, href: "/cars?condition=new" },
  { label: "Used Cars", icon: ShieldCheck, href: "/cars?condition=used" },
  { label: "Sell Your Car", icon: Tag, href: "/sell" },
  { label: "Favorites", icon: Heart, href: "/favorites" },
];

const trust = [
  { label: "Trusted\nDealership", icon: ShieldCheck },
  { label: "Fair Prices", icon: Handshake },
  { label: "24/7 Support", icon: Headphones },
  { label: "Kigali, Rwanda", icon: MapPin },
];

export default function HomePage() {
  const { user, unread } = useAuth();
  const [cars, setCars] = useState<Vehicle[]>([]);
  const [loadingCars, setLoadingCars] = useState(true);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let active = true;

    // The API pages results (48 max per page), so read every page to show all cars.
    async function loadAllCars() {
      try {
        const all: Vehicle[] = [];
        for (let page = 1; page <= 10; page += 1) {
          const { data, meta } = await api.vehicles({ page, pageSize: 48, sort: "newest" });
          all.push(...data);
          if (!data.length || !meta || page >= meta.totalPages) break;
        }
        if (active) {
          setCars(all);
          setOffline(false);
        }
      } catch (err) {
        if (!active) return;
        if (isOffline(err)) {
          setOffline(true);
          setCars(demoVehicles);
        }
      } finally {
        if (active) setLoadingCars(false);
      }
    }

    void loadAllCars();
    return () => {
      active = false;
    };
  }, []);

  const [featuredIndex, setFeaturedIndex] = useState(0);

  // Start on the highlight car when it exists, then rotate through every car.
  const preferredFeatured = useMemo(() => {
    const i = cars.findIndex((c) => c.model === "RAV4" && c.condition === "used");
    return i >= 0 ? i : 0;
  }, [cars]);

  useEffect(() => {
    setFeaturedIndex(preferredFeatured);
  }, [preferredFeatured]);

  useEffect(() => {
    if (cars.length < 2) return;
    const timer = setInterval(() => {
      setFeaturedIndex((prev) => (prev + 1) % cars.length);
    }, 3000);
    return () => clearInterval(timer);
  }, [cars.length]);

  const featured = cars[featuredIndex] ?? cars[0];

  return (
    <main className="app-column-dark relative text-white">
      <section className="relative overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/hero-home.jpg"
          alt="Car parked on a Kigali street at night"
          className="absolute inset-0 h-full w-full object-cover object-[66%_center]"
        />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.98)_0%,rgba(0,0,0,0.92)_34%,rgba(0,0,0,0.35)_66%,rgba(0,0,0,0.05)_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-ink to-transparent" />

        <div className="relative px-5 pb-7 pt-5">
          <div className="flex items-start justify-between">
            <Logo />
            <div className="flex items-center gap-2.5 pt-1">
              <Link href="/notifications" aria-label="Notifications" className="relative grid size-9 place-items-center">
                <Bell className="size-[22px]" strokeWidth={1.9} />
                {unread.notifications > 0 && (
                  <span className="absolute right-0.5 top-0.5 size-2 rounded-full bg-[#e8352b]" />
                )}
              </Link>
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

          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="mt-8">
            <h1 className="text-[41px] font-extrabold leading-[0.93] tracking-[-0.045em]">
              Find Your
              <br />
              Next Car
            </h1>
            <p className="mt-3 max-w-[190px] text-[16px] font-medium italic leading-[1.15]">
              Drive Your Dream
              <br />
              in Kigali
              <svg viewBox="0 0 90 8" className="mt-1.5 h-2 w-24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                <path d="M2 6c22-4 48-5 86-2" strokeLinecap="round" />
              </svg>
            </p>
            <Link
              href="/cars"
              className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-[13px] font-bold text-ink transition hover:bg-white/90"
            >
              Browse Cars <ArrowRight className="size-4" strokeWidth={2.4} />
            </Link>
            <div className="mt-5 flex items-center justify-center gap-1.5">
              {[0, 1, 2].map((i) => (
                <span key={i} className={`size-1.5 rounded-full ${i === 0 ? "bg-white" : "bg-white/35"}`} />
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      <div className="px-4 pt-1">
        <form action="/cars" className="flex items-center gap-2 rounded-full bg-white p-1.5 pl-4 text-ink shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
          <Search className="size-5 shrink-0 text-ink/70" strokeWidth={2.4} />
          <input
            name="q"
            aria-label="Search for cars"
            placeholder="Search for cars..."
            maxLength={60}
            className="min-w-0 flex-1 bg-transparent py-2 text-[13.5px] outline-none placeholder:text-ink/55"
          />
          <button type="submit" aria-label="Search" className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-white">
            <SlidersHorizontal className="size-4" strokeWidth={2} />
          </button>
        </form>

        <div className="mt-4 grid grid-cols-4 gap-2">
          {categories.map((c) => {
            const Icon = c.icon;
            return (
              <Link
                key={c.label}
                href={c.href}
                className="flex flex-col items-center gap-2 rounded-2xl bg-white px-1 py-3.5 text-ink transition active:scale-[0.98]"
              >
                <Icon className="size-7" strokeWidth={1.9} />
                <span className="text-center text-[10.5px] font-bold leading-tight">{c.label}</span>
              </Link>
            );
          })}
        </div>
      </div>

      {offline && (
        <p className="mx-4 mt-4 rounded-full bg-white/10 px-3 py-1.5 text-center text-[9.5px] text-white/70">
          Showing showroom examples — the API is offline
        </p>
      )}

      {featured && (
        <section className="mt-6 px-4">
          <div className="flex items-end justify-between">
            <h2 className="flex items-center gap-2 text-[18px] font-extrabold tracking-[-0.02em]">
              <span className="h-4 w-[3px] rounded-full bg-white" />
              Featured Cars
            </h2>
            <Link href="/cars" className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-white/90">
              See All <ArrowRight className="size-3.5" />
            </Link>
          </div>

          <motion.div
            key={featured.id}
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
          >
            <Link
              href={`/cars/${featured.id}`}
              className="mt-3 flex gap-3 rounded-[22px] bg-white p-3 text-ink shadow-[0_10px_30px_rgba(0,0,0,0.35)]"
            >
              <div className="w-[47%] shrink-0">
                <div className="aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#F4F4F5]">
                  {featured.images[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={featured.images[0].url} alt={`${featured.make} ${featured.model}`} className="h-full w-full object-cover" />
                  ) : (
                    <div className="grid h-full w-full place-items-center text-ink/30">
                      <CarFront className="size-9" />
                    </div>
                  )}
                </div>
              </div>
              <div className="flex min-w-0 flex-1 flex-col py-0.5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="truncate text-[17px] font-extrabold tracking-[-0.02em]">
                    {featured.make} {featured.model}
                  </h3>
                  <Heart className="size-5 shrink-0 text-ink/75" strokeWidth={2} />
                </div>
                <p className="mt-0.5 truncate text-[11.5px] text-ink/60">
                  {[featured.year, featured.transmission, featured.fuel].filter(Boolean).join(" • ")}
                </p>
                <p className="mt-2 text-[15.5px] font-extrabold tracking-[-0.02em]">{formatRwf(featured.priceRwf)}</p>
                <span className="mt-auto inline-flex h-8 items-center justify-center gap-1 rounded-full bg-ink text-[11px] font-semibold text-white">
                  View Details <ArrowRight className="size-3.5" />
                </span>
              </div>
            </Link>
          </motion.div>

          {cars.length > 1 && (
            <div className="mt-2.5 flex items-center justify-center gap-1.5">
              {cars.length <= 8 ? (
                cars.map((c, i) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setFeaturedIndex(i)}
                    aria-label={`Show ${c.make} ${c.model} as featured`}
                    aria-pressed={i === featuredIndex}
                    className={`h-1.5 rounded-full transition-all ${
                      i === featuredIndex ? "w-5 bg-white" : "w-1.5 bg-white/35 hover:bg-white/60"
                    }`}
                  />
                ))
              ) : (
                <span className="text-[9.5px] font-semibold text-white/70">
                  {featuredIndex + 1} / {cars.length}
                </span>
              )}
            </div>
          )}
        </section>
      )}

      <section className="mt-7 px-4">
        <div className="flex items-end justify-between">
          <h2 className="flex items-center gap-2 text-[18px] font-extrabold tracking-[-0.02em]">
            <span className="h-4 w-[3px] rounded-full bg-white" />
            All Cars
          </h2>
          <span className="text-[11.5px] font-semibold text-white/70">{cars.length} available</span>
        </div>

        {loadingCars ? (
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-56 animate-pulse rounded-2xl bg-white/10" />
            ))}
          </div>
        ) : cars.length ? (
          <div className="mt-3 grid grid-cols-2 items-stretch gap-2.5">
            {cars.map((c) => (
              <CarCard key={c.id} car={c} />
            ))}
          </div>
        ) : (
          <p className="mt-3 rounded-2xl bg-white/10 px-4 py-6 text-center text-[11.5px] text-white/70">
            No cars are available right now.
          </p>
        )}
      </section>

      <section className="mt-7 px-4">
        <h2 className="flex items-center gap-2 text-[16px] font-extrabold leading-tight tracking-[-0.02em]">
          <span className="h-4 w-[3px] rounded-full bg-white" />
          Why Choose KIGALI CAR&apos;S TRADE?
        </h2>
        <div className="mt-5 grid grid-cols-4">
          {trust.map((t, i) => {
            const Icon = t.icon;
            return (
              <div key={t.label} className={`flex flex-col items-center gap-2 text-center ${i > 0 ? "border-l border-white/15" : ""}`}>
                <Icon className="size-6" strokeWidth={1.7} />
                <span className="whitespace-pre-line text-[10px] font-semibold leading-tight text-white/90">{t.label}</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="px-4 pb-28 pt-6">
        <div className="flex items-center gap-3 rounded-2xl border border-white/70 bg-[#101010] px-3.5 py-3.5 shadow-[0_0_28px_rgba(255,255,255,0.10)]">
          <Handshake className="size-9 shrink-0" strokeWidth={1.6} />
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-extrabold leading-tight">Sell Your Car Easily!</p>
            <p className="mt-0.5 truncate text-[10.5px] text-white/65">Reach more buyers in Kigali</p>
          </div>
          <Link href="/sell" className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-white px-3 text-[10.5px] font-bold text-ink">
            Post Your Car <ArrowRight className="size-3" />
          </Link>
        </div>
      </section>
    </main>
  );
}
