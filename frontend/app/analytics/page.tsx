"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Car, Download, Eye, Heart, MessageCircle, Phone, Share2 } from "lucide-react";
import { GlassSelect } from "@/components/glass-select";
import { api, isOffline } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { carName, formatCompact } from "@/lib/format";
import { useCurrency } from "@/lib/currency";
import type { AnalyticsOverview } from "@/lib/types";

const RANGES = [
  { label: "Last 7 Days", days: 7 },
  { label: "Last 30 Days", days: 30 },
  { label: "Last 90 Days", days: 90 },
];

function TrendChart({ points }: { points: { date: string; count: number }[] }) {
  const width = 320;
  const height = 130;
  const pad = 8;
  const max = Math.max(1, ...points.map((p) => p.count));
  const coords = points.map((p, i) => {
    const x = pad + (i * (width - pad * 2)) / Math.max(1, points.length - 1);
    const y = height - pad - (p.count / max) * (height - pad * 2 - 12);
    return { x, y, ...p };
  });
  const line = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const area = `${line} L${coords[coords.length - 1]?.x ?? pad},${height - pad} L${pad},${height - pad} Z`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="mt-3 w-full" role="img" aria-label="Views trend">
      <defs>
        <linearGradient id="trend" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(0,0,0,0.18)" />
          <stop offset="100%" stopColor="rgba(0,0,0,0)" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#trend)" />
      <path d={line} fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" />
      {coords.map((c, i) => (
        <circle key={i} cx={c.x} cy={c.y} r={i === coords.length - 3 ? 4 : 2.6} fill="var(--ink)" />
      ))}
      {coords.length > 2 && (
        <>
          <text x={coords[0]!.x} y={height - 1} fontSize="7" fill="rgba(0,0,0,0.45)">
            {coords[0]!.date}
          </text>
          <text x={coords[Math.floor(coords.length / 2)]!.x} y={height - 1} fontSize="7" fill="rgba(0,0,0,0.45)" textAnchor="middle">
            {coords[Math.floor(coords.length / 2)]!.date}
          </text>
          <text x={coords[coords.length - 1]!.x} y={height - 1} fontSize="7" fill="rgba(0,0,0,0.45)" textAnchor="end">
            {coords[coords.length - 1]!.date}
          </text>
        </>
      )}
    </svg>
  );
}

export default function AnalyticsPage() {
  const { user, loading } = useAuth();
  const { format, formatPrice } = useCurrency();
  const [range, setRange] = useState(30);
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [offline, setOffline] = useState(false);
  const [shareNote, setShareNote] = useState("");
  // Install taps are site wide, so only the administrator sees them.
  const [installs, setInstalls] = useState<number | null>(null);

  useEffect(() => {
    if (user?.role !== "admin") return;
    api
      .contactEvents(1)
      .then(({ data }) => setInstalls(data.stats?.installs ?? 0))
      .catch(() => setInstalls(null));
  }, [user]);

  useEffect(() => {
    if (!user) return;
    api
      .analytics(range)
      .then(({ data: d }) => {
        setData(d);
        setOffline(false);
      })
      .catch((err) => {
        if (isOffline(err)) setOffline(true);
      });
  }, [user, range]);

  const trend = data?.trend ?? [];
  const peak = useMemo(() => (trend.length ? Math.max(...trend.map((t) => t.count)) : 0), [trend]);

  async function shareSummary() {
    if (!data) return;
    const text = `${data.stats.totalViews} views · ${data.stats.favorites} favourites · ${data.stats.comments} comments on Kigali Car's Trade.`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "My Kigali Car's Trade analytics", text, url: window.location.href });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${window.location.href}`);
      setShareNote("Summary copied to clipboard");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setShareNote("Could not share your summary");
    }
  }

  if (!loading && !user) {
    return (
      <main className="app-column flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <Eye className="size-9" />
        <h1 className="mt-4 text-xl font-extrabold">Analytics are for the administrator</h1>
        <Link href="/" className="mt-4 rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white">
          Back to home
        </Link>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="app-column bg-[#F4F4F5] pb-24">
        <header className="flex items-center gap-3 bg-white px-4 py-4">
          <Link href="/account" aria-label="Back" className="grid size-8 place-items-center">
            <ArrowLeft className="size-5" />
          </Link>
          <h1 className="flex-1 text-center text-[16px] font-extrabold">Detailed Analytics</h1>
        </header>
        <div className="px-3.5 pt-3 md:mx-auto md:max-w-[920px] md:px-6 md:pt-5">
          {offline && (
            <p className="mb-3 rounded-full bg-white px-3 py-1.5 text-center text-[9.5px] text-ink/60">
              Could not reach the server. Check your connection and try again.
            </p>
          )}
          <div className="grid grid-cols-4 gap-1.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-[74px] animate-pulse rounded-2xl bg-white" />
            ))}
          </div>
          <div className="mt-3 h-44 animate-pulse rounded-2xl bg-white" />
        </div>
      </main>
    );
  }

  return (
    <main className="app-column bg-[#F4F4F5] pb-24">
      <header className="flex items-center gap-3 bg-white px-4 py-4">
        <Link href="/account" aria-label="Back" className="grid size-8 place-items-center">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="flex-1 text-center text-[16px] font-extrabold">Detailed Analytics</h1>
        <button onClick={() => void shareSummary()} aria-label="Share analytics summary" className="grid size-8 place-items-center">
          <Share2 className="size-5" />
        </button>
      </header>

      {shareNote && <p className="bg-ink px-4 py-1.5 text-center text-[10px] font-medium text-white">{shareNote}</p>}

      <div className="px-3.5 pt-2 md:mx-auto md:max-w-[920px] md:px-6 md:pt-5">
        <div className="flex justify-end">
          <GlassSelect
            value={String(range)}
            onChange={(v) => setRange(Number(v))}
            ariaLabel="Date range"
            align="right"
            options={RANGES.map((r) => ({ value: String(r.days), label: r.label }))}
            className="rounded-full border border-white/70 bg-white/60 px-3 py-1.5 text-[10px] font-semibold backdrop-blur-xl shadow-[0_4px_16px_rgba(0,0,0,0.08)]"
            menuClassName="min-w-[150px]"
          />
        </div>

        {offline && (
          <p className="mt-3 rounded-full bg-white px-3 py-1.5 text-center text-[9.5px] text-ink/60">
            Could not reach the server. Check your connection and try again.
          </p>
        )}

        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {[
            { icon: Eye, v: formatCompact(data.stats.totalViews), l: "Views" },
            { icon: MessageCircle, v: String(data.stats.comments), l: "Comments" },
            { icon: Heart, v: formatCompact(data.stats.favorites), l: "Favorites" },
            { icon: Phone, v: String(data.stats.contacts), l: "Contacts" },
          ].map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.l} className="rounded-2xl bg-white px-1 py-3 text-center">
                <Icon className="mx-auto size-4" strokeWidth={2} />
                <p className="mt-1.5 text-[14px] font-extrabold leading-none">{s.v}</p>
                <p className="mt-1 text-[8.5px] text-ink/50">{s.l}</p>
              </div>
            );
          })}
        </div>

        {installs !== null && (
          <div className="mt-3 flex items-center gap-3 rounded-2xl bg-white p-4">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#F5F5F6]">
              <Download className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11.5px] font-extrabold">App install taps</p>
              <p className="text-[9.5px] text-ink/50">Taps on an Install app button, all pages</p>
            </div>
            <p className="text-[16px] font-extrabold leading-none">{formatCompact(installs)}</p>
          </div>
        )}

        <div className="mt-3 rounded-2xl bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-extrabold">Views Trend</p>
            <span className="rounded-full bg-ink px-2 py-0.5 text-[8.5px] font-bold text-white">
              peak {formatCompact(peak)}
            </span>
          </div>
          {trend.length ? (
            <TrendChart points={trend} />
          ) : (
            <p className="mt-6 pb-4 text-center text-[11px] text-ink/50">
              No views recorded in this range yet.
            </p>
          )}
        </div>

        {data.topVehicle && (
          <div className="mt-3 rounded-2xl bg-white p-4">
            <p className="text-[11.5px] font-extrabold">Top Performing Car</p>
            <div className="mt-2 flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={data.topVehicle.image} alt="" className="h-14 w-20 rounded-xl object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-extrabold">
                  {carName(data.topVehicle.make, data.topVehicle.model)}
                </p>
                <p className="text-[9.5px] text-ink/50">
                  {formatCompact(data.topVehicle.views)} views · {formatPrice(data.topVehicle.priceRwf)}
                </p>
              </div>
              <Link
                href={`/cars/${data.topVehicle.id}`}
                className="inline-flex items-center gap-1 rounded-full border border-ink px-2.5 py-1 text-[9px] font-bold"
              >
                View Details <ArrowRight className="size-2.5" />
              </Link>
            </div>
          </div>
        )}

        <div className="mt-3 grid grid-cols-3 gap-1.5">
          {[
            { l: "Cars Sold", v: data.stats.carsSold, icon: Car },
            { l: "Active", v: data.stats.activeVehicles, icon: Car },
            { l: "Success", v: `${Math.round(data.stats.successRate)}%`, icon: ArrowRight },
          ].map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.l} className="rounded-2xl bg-ink px-2 py-3 text-center text-white">
                <Icon className="mx-auto size-4" />
                <p className="mt-1 text-[13px] font-extrabold">{s.v}</p>
                <p className="text-[8px] text-white/55">{s.l}</p>
              </div>
            );
          })}
        </div>
      </div>
    </main>
  );
}
