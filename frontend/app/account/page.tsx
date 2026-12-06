"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  BarChart3,
  Bell,
  Car,
  ChevronRight,
  Globe,
  Heart,
  LayoutGrid,
  LogOut,
  MessageCircle,
  Phone,
  Plus,
  Settings,
  TrendingUp,
  User,
  X,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { api, isOffline } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { carName, formatCompact } from "@/lib/format";
import { displayPhone, useSiteSettings } from "@/lib/site-settings";
import { useCurrency } from "@/lib/currency";
import { prefetchVehicle } from "@/lib/prefetch";
import type { AnalyticsStats, Vehicle } from "@/lib/types";

export default function AccountPage() {
  const { user, loading, signOut, unread } = useAuth();
  const { format } = useCurrency();
  const { telHref, whatsapp, primary } = useSiteSettings();
  const [cars, setCars] = useState<Vehicle[]>([]);
  const [stats, setStats] = useState<AnalyticsStats | null>(null);
  const [carsLoading, setCarsLoading] = useState(true);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (!user) return;
    api
      .myVehicles()
      .then(({ data }) => setCars(data))
      .catch((err) => {
        if (isOffline(err)) setOffline(true);
      })
      .finally(() => setCarsLoading(false));
    api
      .analytics(30)
      .then(({ data }) => setStats(data.stats))
      .catch((err) => {
        if (isOffline(err)) setOffline(true);
      });
  }, [user]);

  if (!loading && !user) {
    return (
      <main className="app-column flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <User className="size-10" />
        <h1 className="mt-4 text-2xl font-extrabold">Call or chat with our team</h1>
        <p className="mt-2 max-w-[290px] text-sm leading-snug text-ink/60">
          Our team will guide you through selling your car safely, confidently, and at the best possible price.
        </p>
        <a
          href={telHref}
          className="mt-5 flex h-11 w-full max-w-[260px] items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-bold text-white"
        >
          <Phone className="size-4" strokeWidth={2.4} /> Call
        </a>
        <a
          href={whatsapp("Hi Kigali Car's Trade! I want to sell my car.")}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 flex h-11 w-full max-w-[260px] items-center justify-center gap-2 rounded-full border border-ink px-6 text-sm font-bold"
        >
          <MessageCircle className="size-4" strokeWidth={2.4} /> Chat on WhatsApp
        </a>
        <p className="mt-2 text-[11px] text-ink/50">{displayPhone(primary.phone)}</p>

      </main>
    );
  }

  const activeCars = cars.filter((c) => c.status !== "sold");
  const soldCars = cars.filter((c) => c.status === "sold");
  const displayName = user?.name ?? "";
  const handle = user?.name?.toLowerCase().replace(/\s+/g, "") ?? "";

  return (
    <main className="app-column bg-[#F4F4F5] pb-24">
      <header className="relative overflow-hidden bg-ink px-4 pb-5 pt-4 text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/hero-home.jpg" alt="" className="absolute inset-0 h-full w-full object-cover object-[70%_center] opacity-45" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.82)_0%,rgba(0,0,0,0.55)_55%,rgba(0,0,0,0.9)_100%)]" />
        <div className="relative">
          <div className="flex items-start justify-between">
            <Logo size="sm" />
            <div className="flex items-center gap-3">
              <Link href="/notifications" aria-label="Notifications" className="relative">
                <Bell className="size-5" />
                {unread.notifications > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 grid min-w-3.5 place-items-center rounded-full bg-white px-1 text-[8px] font-bold text-ink">
                    {unread.notifications}
                  </span>
                )}
              </Link>
              <Link href="/account/edit" aria-label="Settings">
                <Settings className="size-5" />
              </Link>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-3">
            <span className="grid size-16 place-items-center rounded-full border-2 border-white/80 bg-white/10">
              <User className="size-9" strokeWidth={1.8} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 truncate text-[19px] font-extrabold">
                {displayName}
                {user?.verified && (
                  <span className="grid size-4 place-items-center rounded-full bg-white text-[8px] font-bold text-ink">✓</span>
                )}
              </p>
              <p className="truncate text-[10.5px] text-white/65">{user?.email || user?.phone || handle}</p>
            </div>
            {user?.verified && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[8.5px] font-bold text-ink">
                ✓ Verified User
              </span>
            )}
          </div>

          <div className="mt-5 grid grid-cols-3 gap-2">
            {[
              { href: "/account#cars", label: "My Cars", sub: `(${activeCars.length})`, icon: Car },
              { href: "/analytics", label: "My Analytics", icon: BarChart3 },
              { href: "/favorites", label: "My Favorites", icon: Heart },
            ].map((a) => {
              const Icon = a.icon;
              return (
                <Link key={a.label} href={a.href} className="flex flex-col items-center gap-1.5 rounded-2xl bg-white py-3 text-ink">
                  <Icon className="size-5" strokeWidth={2} />
                  <span className="text-center text-[9px] font-bold leading-tight">
                    {a.label}
                    {a.sub ? <span className="block text-[8px] font-medium text-ink/50">{a.sub}</span> : null}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </header>

      <div className="px-3.5 pt-3 md:mx-auto md:max-w-[920px] md:px-6 md:pt-4">
        {offline && (
          <p className="mb-3 rounded-full bg-white px-3 py-1.5 text-center text-[9.5px] text-ink/60">
            Could not reach the server. Check your connection and try again.
          </p>
        )}

        <div className="rounded-2xl bg-white px-4">
          <Link href="/settings" className="flex items-center gap-3 border-b border-ink/10 py-3">
            <Globe className="size-5" />
            <div className="flex-1">
              <p className="text-[12px] font-bold">Language</p>
              <p className="text-[9.5px] text-ink/50">Choose your language</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-ink/15 px-3 py-1 text-[10px] font-semibold">
              {user?.language === "rw"
                ? "🇷🇼 Kinyarwanda"
                : user?.language === "fr"
                  ? "🇫🇷 Français"
                  : user?.language === "sw"
                    ? "🇹🇿 Kiswahili"
                    : "🇬🇧 English"}{" "}
              <ChevronRight className="size-3" />
            </span>
          </Link>
          <Link href="/settings" className="flex items-center gap-3 py-3">
            <LayoutGrid className="size-5" />
            <div className="flex-1">
              <p className="text-[12px] font-bold">Currency</p>
              <p className="text-[9.5px] text-ink/50">Select currency</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-ink/15 px-3 py-1 text-[10px] font-semibold">
              {user?.currency ?? "RWF"} <ChevronRight className="size-3" />
            </span>
          </Link>
        </div>

        <div className="mt-3 rounded-2xl bg-ink px-4 py-4 text-white">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-2 text-[12.5px] font-extrabold">
              <BarChart3 className="size-4" /> Your Activity Overview
            </p>
            <span className="rounded-full border border-white/30 px-2.5 py-0.5 text-[8.5px]">Last 30 Days</span>
          </div>
          <div className="mt-4 grid grid-cols-4 divide-x divide-white/15 text-center">
            {[
              { icon: TrendingUp, v: stats ? formatCompact(stats.totalViews) : "—", l: "Total Views" },
              { icon: Car, v: stats ? String(stats.carsSold) : "—", l: "Cars Sold" },
              { icon: Heart, v: stats ? String(stats.comments) : "—", l: "Comments" },
              { icon: TrendingUp, v: stats ? `${Math.round(stats.successRate)}%` : "—", l: "Success Rate" },
            ].map((s) => {
              const Icon = s.icon;
              return (
                <div key={s.l}>
                  <Icon className="mx-auto size-4" strokeWidth={1.8} />
                  <p className="mt-1 text-[15px] font-extrabold leading-none">{s.v}</p>
                  <p className="mt-1 text-[8px] text-white/55">{s.l}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div id="cars" className="mt-3 rounded-2xl bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-extrabold">{soldCars.length ? "Your Sold Cars" : "Your Cars"}</p>
            <Link href="/cars?mine=true" className="inline-flex items-center gap-1 text-[10px] font-semibold text-ink/60">
              View All <ChevronRight className="size-3" />
            </Link>
          </div>

          {(soldCars.length ? soldCars : activeCars).slice(0, 1).map((car) => (
            <Link
              key={car.id}
              href={`/cars/${car.id}`}
              onPointerEnter={() => void prefetchVehicle(car.id)}
              onPointerDown={() => void prefetchVehicle(car.id)}
              className="mt-3 flex items-center gap-3"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={car.images[0]?.url} alt="" className="h-20 w-28 rounded-xl object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-extrabold">
                  {carName(car.make, car.model)}
                </p>
                <p className="text-[9.5px] text-ink/50">
                  {car.year} · {car.fuel}
                </p>
                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#F1F1F2] px-2 py-0.5 text-[8.5px] font-bold">
                  {car.status === "sold" ? "✓ Sold" : "● Active"}
                </span>
              </div>
              <div className="shrink-0 border-l border-ink/10 pl-3 text-right text-[9px] text-ink/55">
                <p>👁 {formatCompact(car.views ?? 0)}</p>
                <p className="mt-1">💬 {car.commentsCount ?? 0}</p>
                <p className="mt-1">★★★★★</p>
              </div>
            </Link>
          ))}

          {carsLoading && !cars.length && <div className="mt-3 h-24 animate-pulse rounded-xl bg-[#F6F6F7]" />}

          {!cars.length && !carsLoading && (
            <div className="mt-3 rounded-xl bg-[#F6F6F7] p-5 text-center">
              <p className="text-[11.5px] text-ink/60">You haven&apos;t listed any cars yet.</p>
              <Link href="/sell" className="mt-2 inline-flex items-center gap-1 rounded-full bg-ink px-4 py-1.5 text-[10px] font-bold text-white">
                <Plus className="size-3" /> Sell a car
              </Link>
            </div>
          )}
        </div>

        <div className="mt-3 space-y-1 rounded-2xl bg-white p-2">
          <Link href="/account/edit" className="flex items-center justify-between rounded-xl px-3 py-2.5 text-[11.5px] font-semibold hover:bg-black/[0.03]">
            Edit profile &amp; settings <ChevronRight className="size-3.5 text-ink/40" />
          </Link>
          <Link href="/favorites" className="flex items-center justify-between rounded-xl px-3 py-2.5 text-[11.5px] font-semibold hover:bg-black/[0.03]">
            My favourites <ChevronRight className="size-3.5 text-ink/40" />
          </Link>
          <Link href="/cars?mine=true" className="flex items-center justify-between rounded-xl px-3 py-2.5 text-[11.5px] font-semibold hover:bg-black/[0.03]">
            My listings <ChevronRight className="size-3.5 text-ink/40" />
          </Link>
          <Link href="/dislikes" className="flex items-center justify-between rounded-xl px-3 py-2.5 text-[11.5px] font-semibold hover:bg-black/[0.03]">
            <span className="flex items-center gap-1.5">
              <X className="size-3.5 text-ink/45" /> Not interested
            </span>
            <ChevronRight className="size-3.5 text-ink/40" />
          </Link>
          <Link href="/account/edit#notifications" className="flex items-center justify-between rounded-xl px-3 py-2.5 text-[11.5px] font-semibold hover:bg-black/[0.03]">
            Notification settings <ChevronRight className="size-3.5 text-ink/40" />
          </Link>
          {user?.role === "admin" && (
            <Link href="/admin" className="flex items-center justify-between rounded-xl px-3 py-2.5 text-[11.5px] font-semibold hover:bg-black/[0.03]">
              Admin dashboard <ChevronRight className="size-3.5 text-ink/40" />
            </Link>
          )}
          <button
            onClick={() => void signOut().then(() => (window.location.href = "/"))}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-[11.5px] font-semibold text-red-600 hover:bg-red-50"
          >
            Sign out <LogOut className="size-3.5" />
          </button>
        </div>

        {cars.length > 1 && (
          <p className="mt-3 text-center text-[9px] text-ink/40">
            {cars.length} listings · {format(cars.reduce((sum, c) => sum + c.priceRwf, 0))} total value
          </p>
        )}
      </div>
    </main>
  );
}
