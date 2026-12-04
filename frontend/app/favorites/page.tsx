"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Heart } from "lucide-react";
import { CarCard } from "@/components/car-card";
import { api, isOffline } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { loadFavorites, mergeFavorites } from "@/lib/device-favorites";
import type { Vehicle } from "@/lib/types";

export default function FavoritesPage() {
  const { user } = useAuth();
  const [cars, setCars] = useState<Vehicle[]>([]);
  const [offline, setOffline] = useState(false);
  const [loadingCars, setLoadingCars] = useState(true);
  const [notice, setNotice] = useState("");

  const load = () => {
    setLoadingCars(true);
    setNotice("");
    // Guests' hearts are saved for their device, so they load without the API.
    loadFavorites()
      .then((local) => {
        setCars(local);
        if (!user) {
          setOffline(false);
          return;
        }
        return api
          .favorites()
          .then(({ data }) => {
            setCars(mergeFavorites(data, local));
            setOffline(false);
          })
          .catch((err) => {
            if (isOffline(err)) {
              // Only what is really saved on this device; never sample cars.
              setCars(local);
              setOffline(true);
            }
          });
      })
      .catch(() => {
        setCars([]);
        setNotice("Your saved cars could not be loaded. Check your connection and try again.");
      })
      .finally(() => setLoadingCars(false));
  };

  useEffect(() => {
    load();
  }, [user]);

  return (
    <main className="app-column bg-[#F4F4F5] pb-24">
      <header className="flex items-center gap-3 bg-ink px-4 py-4 text-white">
        <Link href="/account" aria-label="Back" className="grid size-8 place-items-center">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="flex-1 text-center text-[16px] font-extrabold tracking-[-0.02em]">My Favorites</h1>
        <Heart className="size-5 fill-white" />
      </header>

      <div className="px-3.5 pt-4 md:px-6 md:pt-6 lg:px-8">
        {loadingCars ? (
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-4 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-56 animate-pulse rounded-2xl bg-white" />
            ))}
          </div>
        ) : cars.length ? (
          <>
            {offline && (
              <p className="mb-3 rounded-full bg-white px-3 py-1.5 text-center text-[9.5px] text-ink/60">
                Could not reach the server — showing what is saved on this device
              </p>
            )}
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-4 xl:grid-cols-4">
              {cars.map((car) => (
                <CarCard
                  key={car.id}
                  car={car}
                  onRemove={(id) => setCars((prev) => prev.filter((c) => c.id !== id))}
                />
              ))}
            </div>
          </>
        ) : notice ? (
          <div className="rounded-2xl bg-white p-8 text-center">
            <Heart className="mx-auto size-8 text-ink/25" />
            <p className="mt-3 text-sm font-bold">Your favourites did not load</p>
            <p className="mt-1 text-[11.5px] text-ink/60">{notice}</p>
            <button
              type="button"
              onClick={load}
              className="mt-4 rounded-full bg-ink px-5 py-2 text-[11.5px] font-bold text-white"
            >
              Try again
            </button>
          </div>
        ) : (
          <div className="rounded-2xl bg-white p-8 text-center">
            <Heart className="mx-auto size-8 text-ink/30" />
            <p className="mt-3 text-sm font-bold">No favourites yet</p>
            <p className="mt-1 text-[11.5px] text-ink/60">Tap the heart on any car to save it here.</p>
            <Link href="/cars" className="mt-4 inline-block rounded-full bg-ink px-5 py-2 text-[11.5px] font-bold text-white">
              Browse cars
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
