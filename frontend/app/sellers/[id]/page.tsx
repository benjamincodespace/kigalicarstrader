"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, BadgeCheck, Car, Eye, Heart, MapPin, MessageCircle, Phone, Share2, Star, User } from "lucide-react";
import { CarCard } from "@/components/car-card";
import { api, ApiError, isOffline } from "@/lib/api";
import { formatCompact, waLink } from "@/lib/format";
import { sharePage } from "@/lib/share";
import { useAuth } from "@/lib/auth";
import type { PublicUser, RatingSummary, Vehicle } from "@/lib/types";

export default function SellerPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [seller, setSeller] = useState<PublicUser | null>(null);
  const [rating, setRating] = useState<RatingSummary>({ average: 0, count: 0 });
  const [cars, setCars] = useState<Vehicle[]>([]);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .user(id)
      .then(({ data }) => active && setSeller(data))
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) setNotFound(true);
        else if (isOffline(err)) setOffline(true);
      });
    api
      .vehicles({ sellerId: id, pageSize: 24 })
      .then(({ data }) => {
        if (!active) return;
        setCars(data);
        setOffline(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isOffline(err)) setOffline(true);
      })
      .finally(() => active && setLoading(false));
    api
      .reviews(id)
      .then(({ data }) => {
        if (active) setRating(data.summary);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [id]);

  async function shareProfile() {
    const outcome = await sharePage({
      path: `/sellers/${seller?.id ?? id}`,
      title: `${seller?.name ?? "Seller"} — Kigali Car's Trade`,
      text: seller
        ? `See the cars ${seller.name} is selling in ${seller.location ?? "Kigali"}, Rwanda.`
        : "See this seller's car listings in Rwanda.",
      image: seller?.avatarUrl,
    });
    if (outcome === "copied") setNotice("Profile link copied");
    else if (outcome === "failed") setNotice("Could not share this profile");
  }

  if (notFound) {
    return (
      <main className="app-column flex min-h-screen flex-col items-center justify-center bg-[#F4F4F5] p-10 text-center">
        <User className="size-9 text-ink/30" />
        <h1 className="mt-4 text-xl font-extrabold">This seller isn&apos;t available</h1>
        <p className="mt-2 text-[12px] text-ink/60">The account may have been removed.</p>
        <Link href="/cars" className="mt-5 rounded-full bg-ink px-5 py-2.5 text-[12px] font-bold text-white">
          Browse cars
        </Link>
      </main>
    );
  }

  if (!seller) {
    if (!loading) {
      return (
        <main className="app-column flex min-h-screen flex-col items-center justify-center bg-[#F4F4F5] p-10 text-center">
          <User className="size-9 text-ink/30" />
          <h1 className="mt-4 text-xl font-extrabold">This seller could not be loaded</h1>
          <p className="mt-2 text-[12px] text-ink/60">Check your connection and try again.</p>
          <Link href="/cars" className="mt-5 rounded-full bg-ink px-5 py-2.5 text-[12px] font-bold text-white">
            Browse cars
          </Link>
        </main>
      );
    }
    return (
      <main className="app-column bg-[#F4F4F5]">
        <header className="h-14 bg-ink" />
        <div className="m-3.5 h-72 animate-pulse rounded-2xl bg-white" />
        <p className="sr-only">Loading seller</p>
      </main>
    );
  }

  const totalViews = cars.reduce((sum, c) => sum + (c.views ?? 0), 0);
  const totalFavorites = cars.reduce((sum, c) => sum + (c.favoritesCount ?? 0), 0);
  const isSelf = user?.id === seller.id;

  return (
    <main className="app-column bg-[#F4F4F5] pb-24">
      <header className="flex items-center gap-3 bg-ink px-4 py-4 text-white">
        <Link href="/cars" aria-label="Back" className="grid size-8 place-items-center">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="flex-1 text-center text-[16px] font-extrabold">Seller Profile</h1>
        <button aria-label="Share seller profile" onClick={() => void shareProfile()} className="grid size-8 place-items-center">
          <Share2 className="size-5" />
        </button>
      </header>

      {notice && <p className="bg-ink/90 px-4 py-1.5 text-center text-[10px] font-medium text-white">{notice}</p>}

      <div className="px-3.5 pt-4 md:px-6 md:pt-6 lg:mx-auto lg:max-w-[1040px] lg:px-8">
        <div className="rounded-2xl bg-white p-5 text-center md:mx-auto md:max-w-[720px] md:p-6">
          <span className="mx-auto grid size-20 place-items-center overflow-hidden rounded-full bg-[#F1F1F2]">
            {seller.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={seller.avatarUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <User className="size-11 text-ink/40" />
            )}
          </span>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-[18px] font-extrabold">
            {seller.name}
            {seller.verified && <BadgeCheck className="size-4" strokeWidth={2.6} />}
          </p>
          <p className="mt-1 flex items-center justify-center gap-1 text-[11px] text-ink/60">
            <Star className="size-3.5 fill-ink" /> {rating.average.toFixed(1)} ({rating.count} {rating.count === 1 ? "review" : "reviews"})
          </p>
          <p className="text-[10px] text-ink/45">
            Member since {seller.joinedAt ? new Date(seller.joinedAt).getFullYear() : new Date().getFullYear()}
            {seller.location ? ` · ${seller.location}` : ""}
          </p>

          <div className="mt-4 grid grid-cols-3 divide-x divide-ink/10 rounded-xl bg-[#F5F5F6] py-3">
            <div>
              <Car className="mx-auto size-4" />
              <p className="mt-1 text-[14px] font-extrabold">{cars.length}</p>
              <p className="text-[8.5px] text-ink/50">Cars Listed</p>
            </div>
            <div>
              <Eye className="mx-auto size-4" />
              <p className="mt-1 text-[14px] font-extrabold">{formatCompact(totalViews)}</p>
              <p className="text-[8.5px] text-ink/50">Total Views</p>
            </div>
            <div>
              <Heart className="mx-auto size-4" />
              <p className="mt-1 text-[14px] font-extrabold">{formatCompact(totalFavorites)}</p>
              <p className="text-[8.5px] text-ink/50">Favourites</p>
            </div>
          </div>

          {isSelf ? (
            <Link href="/account/edit" className="mt-4 inline-flex h-10 w-full items-center justify-center rounded-full bg-ink text-[12px] font-bold text-white">
              Edit your profile
            </Link>
          ) : seller.phone ? (
            <div className="mt-4 grid grid-cols-2 gap-2">
              <a
                href={waLink(seller.phone, `Hello ${seller.name}, I found you on Kigali Car's Trade.`)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-ink text-[11.5px] font-bold text-white"
              >
                <MessageCircle className="size-3.5" /> WhatsApp
              </a>
              <a
                href={`tel:${seller.phone}`}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-ink text-[11.5px] font-bold"
              >
                <Phone className="size-3.5" /> Call
              </a>
            </div>
          ) : (
            <p className="mt-4 rounded-full bg-[#F1F1F2] px-3 py-2 text-[10px] text-ink/55">
              This seller hasn&apos;t added a phone number. Message them from a listing.
            </p>
          )}

          <div className="mt-4 text-left">
            <p className="text-[12px] font-extrabold">About Me</p>
            <p className="mt-1 text-[10.5px] leading-relaxed text-ink/60">
              {seller.bio ?? "This seller hasn't written a bio yet."}
            </p>
            {seller.location && (
              <p className="mt-1.5 inline-flex items-center gap-1 text-[9.5px] text-ink/50">
                <MapPin className="size-3" /> {seller.location}
              </p>
            )}
          </div>
        </div>

        {offline && (
          <p className="mt-3 rounded-full bg-white px-3 py-1.5 text-center text-[9.5px] text-ink/60">
            Could not reach the server. Check your connection and try again.
          </p>
        )}

        <p className="mb-2 mt-4 text-[12px] font-extrabold">Listings</p>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-4 xl:grid-cols-4">
          {cars.map((car) => (
            <CarCard key={car.id} car={car} />
          ))}
        </div>
        {!loading && cars.length === 0 && (
          <div className="rounded-2xl bg-white p-8 text-center">
            <Car className="mx-auto size-7 text-ink/25" />
            <p className="mt-2 text-[11.5px] font-bold">No active listings</p>
            <p className="mt-1 text-[10px] text-ink/50">This seller has no cars available right now.</p>
          </div>
        )}
      </div>
    </main>
  );
}
