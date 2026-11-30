"use client";

import Link from "next/link";
import { ArrowRight, Calendar, Car, Heart } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatRwf } from "@/lib/format";
import type { Vehicle } from "@/lib/types";

export function CarCard({
  car,
  onFavoriteChange,
  wide = false,
}: {
  car: Vehicle;
  onFavoriteChange?: () => void;
  /** Full-width single-column layout: bigger photo, details and button below. */
  wide?: boolean;
}) {
  const { user } = useAuth();
  const [liked, setLiked] = useState(Boolean(car.isFavorite));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setLiked(Boolean(car.isFavorite));
  }, [car.isFavorite]);

  async function toggleFavorite(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
      return;
    }
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (liked) await api.removeFavorite(car.id);
      else await api.addFavorite(car.id);
      setLiked(!liked);
      onFavoriteChange?.();
    } catch {
      setError("Could not update favourites");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Link
      href={`/cars/${car.id}`}
      className={`group relative flex h-full flex-col overflow-hidden border border-black/[0.06] bg-white text-ink shadow-[0_2px_10px_rgba(0,0,0,0.06)] transition hover:shadow-[0_8px_24px_rgba(0,0,0,0.1)] ${
        wide ? "rounded-none p-3 md:p-4" : "rounded-2xl p-2.5 md:p-3.5"
      }`}
    >
      <span className="absolute left-2.5 top-2.5 z-10 rounded-full bg-ink px-2.5 py-0.5 text-[10px] font-bold capitalize text-white">
        {car.condition}
      </span>
      <button
        type="button"
        aria-label={liked ? "Remove from favourites" : "Add to favourites"}
        onClick={toggleFavorite}
        className="absolute right-2 top-2 z-10 grid size-7 place-items-center rounded-full text-ink/70"
      >
        <Heart className={`size-4 ${liked ? "fill-ink text-ink" : ""}`} strokeWidth={2} />
      </button>

      <div
        className={`relative mt-6 w-full overflow-hidden rounded-xl bg-muted ${
          wide ? "aspect-[16/9] md:aspect-[2/1]" : "aspect-[4/3]"
        }`}
      >
        {car.images[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={car.images[0].url}
            alt={`${car.make} ${car.model}`}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-ink/40">
            <Car className="size-8" />
          </div>
        )}
      </div>

      <h3
        className={`mt-2 truncate font-extrabold leading-tight tracking-[-0.01em] ${
          wide ? "text-[17px] md:text-[19px]" : "text-[13.5px] md:text-[15px]"
        }`}
      >
        {car.make} {car.model}
      </h3>
      <div
        className={`mt-1 flex min-w-0 items-center gap-1 font-medium text-ink/55 ${
          wide ? "text-[11px] md:text-[12px]" : "text-[9px] md:text-[10px]"
        }`}
      >
        <Calendar className={`shrink-0 ${wide ? "size-3" : "size-2.5"}`} />
        <span className="truncate">{[car.year, car.fuel, car.transmission].filter(Boolean).join(" · ")}</span>
      </div>
      <p
        className={`font-extrabold tracking-[-0.01em] ${
          wide ? "mt-2 text-[18px] md:text-[20px]" : "mt-1.5 text-[14.5px] md:mt-2 md:text-[16px]"
        }`}
      >
        {formatRwf(car.priceRwf)}
      </p>
      {error && (
        <span role="alert" className="mt-1 text-[8.5px] font-medium text-red-600">
          {error}
        </span>
      )}
      <span
        className={`mt-auto flex items-center justify-center gap-1 rounded-full border border-ink font-bold ${
          wide ? "h-10 text-[12px] md:h-11 md:text-[13px]" : "h-7 text-[9.5px] md:h-8 md:text-[10.5px]"
        }`}
      >
        View Details <ArrowRight className={wide ? "size-3.5" : "size-3"} />
      </span>
    </Link>
  );
}
