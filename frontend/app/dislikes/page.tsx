"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Loader2, RotateCcw, X } from "lucide-react";
import { api, isOffline } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { mergeDislikes, readLocalDislikes, removeLocalDislike } from "@/lib/dislikes";
import { carName } from "@/lib/format";
import { useCurrency } from "@/lib/currency";
import { prefetchVehicle } from "@/lib/prefetch";
import type { DislikedVehicle } from "@/lib/types";

export default function DislikesPage() {
  const { user, loading } = useAuth();
  const { formatPrice } = useCurrency();
  const [rows, setRows] = useState<DislikedVehicle[]>([]);
  const [offline, setOffline] = useState(false);
  const [loadingRows, setLoadingRows] = useState(true);
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    if (!user) {
      setLoadingRows(false);
      return;
    }
    let active = true;
    setLoadingRows(true);
    setRows(readLocalDislikes());
    api
      .dislikes()
      .then(({ data }) => {
        if (!active) return;
        setRows(mergeDislikes(data, readLocalDislikes()));
        setOffline(false);
      })
      .catch((err) => {
        if (active && isOffline(err)) setOffline(true);
      })
      .finally(() => {
        if (active) setLoadingRows(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  async function bringBack(id: string) {
    setBusyId(id);
    try {
      await api.removeDislike(id);
    } catch {
      // Offline or already gone: drop it from the list either way.
    } finally {
      removeLocalDislike(id);
      setBusyId("");
      setRows((prev) => prev.filter((row) => row.vehicle.id !== id));
    }
  }

  return (
    <main className="app-column min-h-screen bg-[#F4F4F5] pb-24">
      <header className="flex items-center gap-3 bg-ink px-4 py-4 text-white">
        <Link href="/account" aria-label="Back" className="grid size-8 place-items-center">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="flex-1 text-center text-[16px] font-extrabold tracking-[-0.02em]">Not Interested</h1>
        <X className="size-5" strokeWidth={2.2} />
      </header>

      <div className="px-3.5 pt-4 md:px-6 md:pt-6 lg:px-8">
        {!loading && !user ? (
          <div className="rounded-2xl bg-white p-8 text-center">
            <p className="text-sm font-bold">Sign in to hide cars</p>
            <p className="mt-1 text-[11.5px] text-ink/60">Cars you remove and your reasons stay on this device, or on the administrator account.</p>
            <Link
              href="/"
              className="mt-4 inline-block rounded-full bg-ink px-5 py-2 text-[11.5px] font-bold text-white"
            >
              Back to home
            </Link>
          </div>
        ) : loadingRows ? (
          <div className="space-y-2.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-2xl bg-white" />
            ))}
          </div>
        ) : rows.length ? (
          <>
            {offline && (
              <p className="mb-3 rounded-full bg-white px-3 py-1.5 text-center text-[9.5px] text-ink/60">
                Could not load your list — check your connection
              </p>
            )}
            <ul className="space-y-2.5 md:grid md:grid-cols-2 md:gap-2.5 md:space-y-0">
              <AnimatePresence initial={false}>
                {rows.map((row) => (
                  <motion.li
                    key={row.vehicle.id}
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: 40, height: 0, marginBottom: 0 }}
                    transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                    className="overflow-hidden rounded-2xl bg-white p-2.5"
                  >
                    <div className="flex gap-3">
                      <Link
                        href={`/cars/${row.vehicle.id}`}
                        onPointerEnter={() => void prefetchVehicle(row.vehicle.id)}
                        onPointerDown={() => void prefetchVehicle(row.vehicle.id)}
                        className="relative size-[92px] shrink-0 overflow-hidden rounded-xl bg-muted"
                      >
                        {row.vehicle.images[0] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={row.vehicle.images[0].url}
                            alt={carName(row.vehicle.make, row.vehicle.model)}
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </Link>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            href={`/cars/${row.vehicle.id}`}
                            onPointerEnter={() => void prefetchVehicle(row.vehicle.id)}
                            className="truncate text-[13px] font-extrabold leading-tight"
                          >
                            {carName(row.vehicle.make, row.vehicle.model)}
                          </Link>
                          <button
                            type="button"
                            onClick={() => void bringBack(row.vehicle.id)}
                            disabled={busyId === row.vehicle.id}
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-ink px-2.5 text-[9.5px] font-bold disabled:opacity-50"
                          >
                            {busyId === row.vehicle.id ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <RotateCcw className="size-3" />
                            )}
                            Bring back
                          </button>
                        </div>
                        <p className="mt-0.5 truncate text-[10px] text-ink/55">
                          {[row.vehicle.year, row.vehicle.fuel, row.vehicle.transmission].filter(Boolean).join(" · ")}
                        </p>
                        <p className="mt-0.5 text-[12px] font-extrabold">{formatPrice(row.vehicle.priceRwf)}</p>
                        <p className="mt-auto truncate text-[10px] italic text-ink/50">
                          &ldquo;{row.reason || "No reason given"}&rdquo;
                        </p>
                      </div>
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </>
        ) : (
          <div className="rounded-2xl bg-white p-8 text-center">
            <p className="text-sm font-bold">Nothing hidden yet</p>
            <p className="mt-1 text-[11.5px] text-ink/60">Tap × on any car to remove it and tell us why.</p>
            <Link
              href="/cars"
              className="mt-4 inline-block rounded-full bg-ink px-5 py-2 text-[11.5px] font-bold text-white"
            >
              Browse cars
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
