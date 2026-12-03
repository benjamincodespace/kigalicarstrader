"use client";

import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { hydrateFavorites, isLocallyFavorite, removeFavorite, saveFavorite } from "@/lib/device-favorites";
import { recordFeedback } from "@/lib/recommender";
import type { Vehicle } from "@/lib/types";

/**
 * A heart that always works: guests save the car to their device in Postgres,
 * signed-in buyers also sync it to the API in the background. It never
 * redirects to login, and a heart that cannot be saved flips back.
 */
export function FavoriteButton({
  car,
  className = "",
  iconClassName = "size-5",
  label = "Save to favourites",
}: {
  car: Vehicle;
  className?: string;
  iconClassName?: string;
  label?: string;
}) {
  const { user } = useAuth();
  const [liked, setLiked] = useState(() => Boolean(car.isFavorite) || isLocallyFavorite(car.id));

  // The saved cars arrive with one request; until then the heart shows the
  // server's own flag so it never flashes empty.
  useEffect(() => {
    let active = true;
    hydrateFavorites()
      .then(() => {
        if (active) setLiked(Boolean(car.isFavorite) || isLocallyFavorite(car.id));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [car.id, car.isFavorite]);

  function toggle(event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();

    const next = !liked;
    setLiked(next);
    void (next ? saveFavorite(car) : removeFavorite(car.id)).catch(() => setLiked(!next));

    recordFeedback(car, next ? 1 : 0, next ? 2 : 1);

    if (user) {
      (next ? api.addFavorite(car.id) : api.removeFavorite(car.id)).catch(() => undefined);
    }
  }

  return (
    <button
      type="button"
      aria-pressed={liked}
      aria-label={liked ? "Remove from favourites" : label}
      title={liked ? "Remove from favourites" : label}
      onClick={toggle}
      className={`grid place-items-center transition active:scale-90 ${className}`}
    >
      <Heart className={`${iconClassName} ${liked ? "fill-current" : ""}`} strokeWidth={2} />
    </button>
  );
}
