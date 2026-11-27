"use client";

import Link from "next/link";
import { ArrowRight, Calendar, Car, Fuel, Heart, Settings2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatRwf } from "@/lib/format";
import type { Vehicle } from "@/lib/types";

export function CarCard({
  car,
  layout = "grid",
  onFavoriteChange,
}: {
  car: Vehicle;
  layout?: "grid" | "list";
  onFavoriteChange?: () => void;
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

  const media = (
    <>
      <span className="absolute left-2 top-2 z-10 rounded-full bg-ink/90 px-2.5 py-0.5 text-[10px] font-bold capitalize text-white shadow-sm backdrop-blur">
        {car.condition}
      </span>
      <button
        type="button"
        aria-label={liked ? "Remove from favourites" : "Add to favourites"}
        onClick={toggleFavorite}
        className="absolute right-2 top-2 z-10 grid size-7 place-items-center rounded-full bg-white/90 text-ink/70 shadow-sm backdrop-blur"
      >
        <Heart className={`size-4 ${liked ? "fill-ink text-ink" : ""}`} strokeWidth={2} />
      </button>
      {car.images[0] ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={car.images[0].url}
          alt={`${car.make} ${car.model}`}
          loading="lazy"
          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-muted text-ink/40">
          <Car className="size-10" />
        </div>
      )}
    </>
  );

  const details = (
    <>
      <h3 className="truncate text-[13.5px] font-extrabold tracking-[-0.01em]">
        {car.make} {car.model}
      </h3>
      <div className="mt-1 flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-[9px] font-medium text-ink/55">
        <span className="inline-flex shrink-0 items-center gap-1">
          <Calendar className="size-2.5" />
          {car.year}
        </span>
        {car.fuel && (
          <>
            <span className="h-2.5 w-px shrink-0 bg-ink/20" />
            <span className="inline-flex shrink-0 items-center gap-1">
              <Fuel className="size-2.5" />
              {car.fuel}
            </span>
          </>
        )}
        {car.transmission && (
          <>
            <span className="h-2.5 w-px shrink-0 bg-ink/20" />
            <span className="inline-flex shrink-0 items-center gap-1">
              <Settings2 className="size-2.5" />
              {car.transmission}
            </span>
          </>
        )}
      </div>
      <p className="mt-1.5 text-[14.5px] font-extrabold tracking-[-0.01em]">{formatRwf(car.priceRwf)}</p>
    </>
  );

  const action = (
    <span className="mt-auto flex h-7 items-center justify-center gap-1 rounded-full border border-ink text-[9.5px] font-bold">
      View Details <ArrowRight className="size-3" />
    </span>
  );

  if (layout === "list") {
    return (
      <Link
        href={`/cars/${car.id}`}
        className="group relative flex h-full gap-3 overflow-hidden rounded-2xl border border-black/[0.06] bg-white p-2.5 text-ink shadow-[0_2px_10px_rgba(0,0,0,0.06)] transition hover:shadow-[0_8px_24px_rgba(0,0,0,0.1)]"
      >
        <div className="relative h-36 w-[46%] shrink-0 overflow-hidden rounded-xl bg-[#F4F4F5]">
          {media}
        </div>
        <div className="flex min-w-0 flex-1 flex-col py-0.5">
          {details}
          {error && (
            <span role="alert" className="mt-1 text-[8.5px] font-medium text-red-600">
              {error}
            </span>
          )}
          <div className="mt-2 flex flex-1 flex-col justify-end">{action}</div>
        </div>
      </Link>
    );
  }

  return (
    <Link
      href={`/cars/${car.id}`}
      className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-black/[0.06] bg-white text-ink shadow-[0_2px_10px_rgba(0,0,0,0.06)] transition hover:shadow-[0_8px_24px_rgba(0,0,0,0.1)]"
    >
      {/* Photo fills the full card width; the badges sit over the image. */}
      <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden bg-[#F4F4F5]">
        {media}
      </div>
      <div className="flex flex-1 flex-col p-2.5">
        {details}
        {error && (
          <span role="alert" className="mt-1 text-[8.5px] font-medium text-red-600">
            {error}
          </span>
        )}
        <div className="mt-2 flex flex-1 flex-col justify-end">{action}</div>
      </div>
    </Link>
  );
}
