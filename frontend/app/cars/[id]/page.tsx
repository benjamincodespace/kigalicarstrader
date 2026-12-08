"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BarChart3,
  Calendar,
  Camera,
  Car,
  ChevronDown,
  Cog,
  Eye,
  Flag,
  Fuel,
  Gauge,
  Heart,
  List,
  Loader2,
  MapPin,
  MessageCircle,
  MessageSquare,
  Palette,
  Pencil,
  Phone,
  Settings2,
  Share2,
  Star,
  Trash2,
  TrendingUp,
  User,
  X,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { BrokenPhoto } from "@/components/broken-photo";
import { CarCard } from "@/components/car-card";
import { CommentsSection } from "@/components/comments";
import { PhotoStory } from "@/components/photo-story";
import { api, ApiError, isAlreadyDeleted, isOffline } from "@/lib/api";
import { cachedVehicle, putVehicle } from "@/lib/prefetch";
import { hydrateFavorites, isLocallyFavorite, removeFavorite, saveFavorite } from "@/lib/device-favorites";
import { applyCarPreferences } from "@/lib/car-actions";
import { rememberViewed } from "@/lib/recently-viewed";
import { recordFeedback } from "@/lib/recommender";
import { useAuth } from "@/lib/auth";
import { carName, formatKm, timeAgo, waLink } from "@/lib/format";
import { carChatMessage, carShareLink } from "@/lib/whatsapp";
import { useCurrency } from "@/lib/currency";
import { confirmGlass } from "@/lib/glass-dialog";
import { sharePage } from "@/lib/share";
import type { Vehicle, VehicleDetail } from "@/lib/types";

const REPORT_REASONS = [
  "The car is no longer available",
  "Suspected scam or fraud",
  "Wrong or misleading details",
  "Offensive content",
  "Duplicate listing",
];

export default function VehiclePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { formatPrice } = useCurrency();
  // A car the buyer hovered or tapped a moment ago is already in memory: paint
  // it on the first render and let the request below only refresh it.
  const [detail, setDetail] = useState<VehicleDetail | null>(() => cachedVehicle(id));
  const [loading, setLoading] = useState(() => !cachedVehicle(id));
  const [notFound, setNotFound] = useState(false);
  const [idx, setIdx] = useState(0);
  // A photo whose bytes never arrive (storage unreachable, slow data) shows
  // the same car placeholder as a listing without photos, not a broken frame.
  const [brokenPhoto, setBrokenPhoto] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const [liked, setLiked] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeOk, setNoticeOk] = useState(false);
  const [offline, setOffline] = useState(false);
  const [ownerBusy, setOwnerBusy] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]!);
  const [reportBusy, setReportBusy] = useState(false);
  const [similar, setSimilar] = useState<Vehicle[]>([]);
  const currentId = detail?.vehicle.id;
  const currentMake = detail?.vehicle.make;

  useEffect(() => {
    let active = true;
    const ready = cachedVehicle(id);
    if (ready) {
      setDetail(ready);
      rememberViewed(ready.vehicle);
      setLiked(ready.isFavorite || isLocallyFavorite(id));
      setNotFound(false);
      setIdx(0);
      setLoading(false);
    } else {
      setDetail(null);
      setLoading(true);
    }
    api
      .vehicle(id)
      .then(({ data }) => {
        if (!active) return;
        putVehicle(id, data);
        rememberViewed(data.vehicle);
        setDetail(data);
        setLiked(data.isFavorite || isLocallyFavorite(id));
        setNotFound(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isOffline(err)) {
          // Keep whatever is cached for this car; never invent a listing.
          setOffline(true);
        } else if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
        }
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [id]);

  // The saved cars are fetched once per page load; apply them to the heart as
  // soon as they land without touching the API's own isFavorite answer.
  useEffect(() => {
    let active = true;
    hydrateFavorites()
      .then(() => {
        if (active) setLiked((prev) => prev || isLocallyFavorite(id));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [id]);

  // Similar listings: same make, ranked by the same on-device model the feed
  // uses, so the buyer's price range and favourite models lead the rail.
  useEffect(() => {
    if (!currentId || !currentMake) return;
    let active = true;
    api
      .vehicles({ make: currentMake, pageSize: 12, sort: "newest", count: false })
      .then(({ data }) => {
        if (!active) return;
        const others = data.filter((car) => car.id !== currentId && car.status === "active");
        setSimilar(applyCarPreferences(others).slice(0, 8));
      })
      .catch(() => {
        if (active) setSimilar([]);
      });
    return () => {
      active = false;
    };
  }, [currentId, currentMake]);

  function flash(message: string, ok = false) {
    setNotice(message);
    setNoticeOk(ok);
  }

  if (loading) {
    return (
      <main className="app-column bg-white">
        <div className="h-[320px] animate-pulse bg-ink/80" />
        <div className="space-y-3 p-5">
          <div className="h-6 w-1/2 animate-pulse rounded bg-black/10" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-black/10" />
          <div className="h-8 w-1/3 animate-pulse rounded bg-black/10" />
        </div>
      </main>
    );
  }

  if (notFound || !detail) {
    return (
      <main className="app-column flex flex-col items-center justify-center bg-white p-10 text-center">
        <h1 className="text-xl font-bold">This car isn&apos;t available</h1>
        <p className="mt-2 text-sm text-ink/60">It may have been sold or removed.</p>
        <Link href="/cars" className="mt-5 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white">
          Browse cars
        </Link>
      </main>
    );
  }

  const { vehicle, seller, rating } = detail;
  const name = carName(vehicle.make, vehicle.model);
  // The year is optional on a listing.
  const yearPrefix = vehicle.year > 0 ? `${vehicle.year} ` : "";
  const images = vehicle.images;
  const isOwner = user?.id === seller.id;
  const isAdmin = user?.role === "admin";
  const canManage = isOwner || isAdmin;
  const sold = vehicle.status === "sold";
  const highlights = [
    vehicle.bodyType && { icon: Car, v: vehicle.bodyType, l: "Type" },
    vehicle.engine && { icon: Cog, v: vehicle.engine, l: "Engine" },
    vehicle.mileageKm !== undefined && {
      icon: Gauge,
      v: vehicle.mileageKm ? formatKm(vehicle.mileageKm) : "Brand new",
      l: "Mileage",
    },
    vehicle.transmission && { icon: Settings2, v: vehicle.transmission, l: "Transmission" },
    vehicle.fuel && { icon: Fuel, v: vehicle.fuel, l: "Fuel" },
    vehicle.color && { icon: Palette, v: vehicle.color, l: "Color" },
  ].filter(Boolean) as { icon: typeof Car; v: string; l: string }[];

  async function toggleFavorite() {
    // Optimistic and local-first: the heart works signed out, offline, or when
    // the API rejects the request. Signed-in buyers also sync to the server.
    const next = !liked;
    setLiked(next);
    setDetail((prev) =>
      prev
        ? {
            ...prev,
            isFavorite: next,
            vehicle: {
              ...prev.vehicle,
              favoritesCount: Math.max(0, (prev.vehicle.favoritesCount ?? 0) + (next ? 1 : -1)),
            },
          }
        : prev,
    );
    const saving = next ? saveFavorite(vehicle) : removeFavorite(vehicle.id);
    void saving.catch(() => {
      setLiked(!next);
      flash("Could not update your favourites. Try again.", false);
    });
    recordFeedback(vehicle, next ? 1 : 0, next ? 2 : 1);

    if (!user) {
      flash(next ? "Saved to your favourites" : "Removed from favourites", true);
      return;
    }
    try {
      if (next) await api.addFavorite(vehicle.id);
      else await api.removeFavorite(vehicle.id);
      flash(next ? "Saved to favourites" : "Removed from favourites", true);
    } catch {
      flash(next ? "Saved on this device" : "Removed from favourites", true);
    }
  }

  async function share() {
    const outcome = await sharePage({
      path: `/cars/${vehicle.id}`,
      title: `${yearPrefix}${name} · ${formatPrice(vehicle.priceRwf)}`,
      text: `Check out this ${yearPrefix}${name} on Kigali Car's Trade — ${formatPrice(vehicle.priceRwf)}.`,
      image: images[0]?.url,
    });
    if (outcome === "copied") flash("Link copied to clipboard", true);
    else if (outcome === "failed") flash("Could not share this listing");
  }

  async function markSold() {
    if (
      !(await confirmGlass({
        title: sold ? "Relist this car?" : "Mark this car as sold?",
        message: sold ? "It will show as available again." : "Buyers will see it as sold.",
        confirmLabel: sold ? "Relist" : "Mark sold",
      }))
    )
      return;
    setOwnerBusy("sold");
    try {
      const { data } = await api.markSold(vehicle.id, !sold);
      setDetail((prev) => (prev ? { ...prev, vehicle: { ...prev.vehicle, status: data.status } } : prev));
      flash(sold ? "Listing is active again" : "Listing marked as sold", true);
    } catch {
      flash("Could not update this listing");
    } finally {
      setOwnerBusy("");
    }
  }

  async function deleteListing() {
    if (
      !(await confirmGlass({
        title: "Delete this listing?",
        message: "This cannot be undone.",
        confirmLabel: "Delete",
      }))
    )
      return;
    setOwnerBusy("delete");
    try {
      await api.deleteVehicle(vehicle.id);
      router.push("/cars?mine=true");
    } catch (err) {
      if (isAlreadyDeleted(err)) {
        router.push("/cars?mine=true");
        return;
      }
      flash("Could not delete this listing");
      setOwnerBusy("");
    }
  }

  async function submitReport() {
    setReportBusy(true);
    try {
      await api.reportVehicle(vehicle.id, reportReason);
      setReportOpen(false);
      flash("Report sent to the moderators", true);
    } catch (err) {
      flash(err instanceof ApiError ? err.message : "Could not send the report");
    } finally {
      setReportBusy(false);
    }
  }

  // The chat message carries the listing's own link, so WhatsApp shows the car's
  // photo next to the text, and then the photo's own link so it can be opened
  // directly (see lib/whatsapp.ts). The domain comes from the page's server
  // render, so it is the one the buyer is actually on.
  const message = carChatMessage(
    vehicle,
    carShareLink(vehicle.id),
    `Hello, I'm interested in your ${yearPrefix}${name} on Kigali Car's Trade.`,
    images[0]?.url,
  );

  return (
    <main className="app-column relative bg-white pb-28 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:pl-0 lg:pr-8 lg:pb-12">
      <div className="lg:sticky lg:top-0">
      <div className="relative bg-ink">
        {images[idx] && brokenPhoto !== images[idx]!.url ? (
          <button onClick={() => setFull(true)} className="block w-full" aria-label="View photo full screen">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={images[idx]!.url}
              alt={name}
              onError={() => setBrokenPhoto(images[idx]!.url)}
              className="aspect-[4/3] w-full object-cover md:aspect-[16/10] lg:aspect-[4/3]"
            />
          </button>
        ) : brokenPhoto ? (
          <BrokenPhoto
            className="aspect-[4/3] w-full md:aspect-[16/10] lg:aspect-[4/3]"
            label="This photo could not be loaded"
            iconClassName="size-12"
          />
        ) : (
          <div className="grid aspect-[4/3] place-items-center text-white/40 md:aspect-[16/10] lg:aspect-[4/3]">
            <Car className="size-16" />
          </div>
        )}

        <div className="absolute inset-x-0 top-0 flex items-start justify-between px-4 pt-4">
          <button
            onClick={() => router.back()}
            aria-label="Back"
            className="grid size-9 place-items-center rounded-full bg-black/55 text-white backdrop-blur"
          >
            <ArrowLeft className="size-[18px]" />
          </button>
          <div className="pt-1 text-white">
            <Logo size="sm" />
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => void toggleFavorite()}
              aria-label={liked ? "Remove from favourites" : "Add to favourites"}
              aria-pressed={liked}
              className="grid size-9 place-items-center rounded-full bg-black/55 text-white backdrop-blur"
            >
              <Heart className={`size-[18px] ${liked ? "fill-white" : ""}`} />
            </button>
            <button onClick={() => void share()} aria-label="Share listing" className="grid size-9 place-items-center rounded-full bg-black/55 text-white backdrop-blur">
              <Share2 className="size-[18px]" />
            </button>
          </div>
        </div>

        <span className="absolute bottom-3 right-4 inline-flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-[10.5px] font-semibold text-white backdrop-blur">
          <Camera className="size-3.5" /> {idx + 1} / {Math.max(images.length, 1)}
        </span>
      </div>

      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto bg-ink px-3 pb-3 no-scrollbar">
          {images.map((img, i) => (
            <button
              key={`${img.url}-${i}`}
              onClick={() => setIdx(i)}
              aria-label={`Photo ${i + 1}`}
              className={`h-[62px] w-[86px] shrink-0 overflow-hidden rounded-lg border-2 ${i === idx ? "border-white" : "border-white/20"}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      </div>

      <div className="px-5 pt-4 lg:px-0 lg:pt-6">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-[27px] font-extrabold leading-tight tracking-[-0.035em] lg:text-[33px]">{name}</h1>
          {seller.verified && (
            <span className="mt-1.5 inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F0F0F1] px-2.5 py-1 text-[9.5px] font-bold">
              <BadgeCheck className="size-3.5" strokeWidth={2.4} /> Verified Seller
            </span>
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] font-medium text-ink/70 lg:mt-3 lg:text-[12.5px]">
          {[
            vehicle.year > 0 ? { key: "year", node: <><Calendar className="size-3.5" /> {vehicle.year}</> } : null,
            vehicle.fuel ? { key: "fuel", node: <><Fuel className="size-3.5" /> {vehicle.fuel}</> } : null,
            vehicle.transmission
              ? { key: "transmission", node: <><Settings2 className="size-3.5" /> {vehicle.transmission}</> }
              : null,
            { key: "location", node: <><MapPin className="size-3.5" /> {vehicle.location ?? "Kigali"}</> },
          ]
            .filter((item): item is NonNullable<typeof item> => item !== null)
            .map((item, index) => (
              <span key={item.key} className="inline-flex items-center gap-3">
                {index > 0 && <span className="h-3 w-px bg-ink/20" />}
                <span className="inline-flex items-center gap-1">{item.node}</span>
              </span>
            ))}
        </div>

        <p className="mt-2.5 text-[26px] font-extrabold tracking-[-0.03em] lg:text-[31px]">{formatPrice(vehicle.priceRwf)}</p>
        {sold && (
          <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-[9.5px] font-bold text-white">
            Sold
          </p>
        )}

        <div className="mt-3 grid grid-cols-[1.35fr_1fr] gap-2.5 lg:mt-4 lg:gap-3">
          {seller.phone ? (
            <a
              href={waLink(seller.phone, message)}
              target="_blank"
              rel="noreferrer"
              className="flex h-11 items-center justify-center gap-2 rounded-full bg-ink text-[12.5px] font-bold text-white"
            >
              <MessageCircle className="size-4" strokeWidth={2.2} /> Chat on WhatsApp
            </a>
          ) : (
            <button
              onClick={() => flash("This seller hasn't added a phone number yet.")}
              className="flex h-11 items-center justify-center gap-2 rounded-full bg-ink text-[12.5px] font-bold text-white"
            >
              <MessageCircle className="size-4" strokeWidth={2.2} /> Chat on WhatsApp
            </button>
          )}
          {seller.phone ? (
            <a
              href={`tel:${seller.phone}`}
              className="flex h-11 items-center justify-center gap-2 rounded-full border border-ink text-[12.5px] font-bold"
            >
              <Phone className="size-4" strokeWidth={2.2} /> Call Now
            </a>
          ) : (
            <button
              onClick={() => flash("This seller hasn't added a phone number yet.")}
              className="flex h-11 items-center justify-center gap-2 rounded-full border border-ink text-[12.5px] font-bold"
            >
              <Phone className="size-4" strokeWidth={2.2} /> Call Now
            </button>
          )}
        </div>
        {notice && (
          <p
            role="status"
            className={`mt-2 rounded-lg px-2.5 py-1.5 text-center text-[10.5px] font-medium ${
              noticeOk ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"
            }`}
          >
            {notice}
          </p>
        )}

        <section className="mt-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-[14.5px] font-extrabold">
              <List className="size-4" strokeWidth={2.6} /> Overview
            </h2>
            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-ink/80">
              Key Highlights <ChevronDown className="size-3.5" />
            </span>
          </div>
          {vehicle.description && <p className="mt-2 text-[11.5px] leading-relaxed text-ink/70">{vehicle.description}</p>}

          {highlights.length > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-y-3 rounded-2xl bg-[#F2F2F3] px-3 py-3.5">
              {highlights.map((h, i) => {
                const Icon = h.icon;
                return (
                  <div key={h.l} className={`flex items-center gap-2 px-1 ${i % 3 !== 2 ? "border-r border-ink/10" : ""}`}>
                    <Icon className="size-4 shrink-0" strokeWidth={1.9} />
                    <div className="min-w-0 leading-tight">
                      <p className="truncate text-[10px] font-bold lg:text-[11.5px]">{h.v}</p>
                      <p className="truncate text-[8.5px] text-ink/55 lg:text-[9.5px]">{h.l}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="mt-4 rounded-2xl border border-ink/10 px-3 py-3">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-ink text-white">
              {seller.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={seller.avatarUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <User className="size-6" strokeWidth={2} />
              )}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="flex items-center gap-1 text-[13px] font-extrabold">
                {seller.name} {seller.verified && <BadgeCheck className="size-3.5" strokeWidth={2.6} />}
              </p>
              <p className="mt-0.5 text-[10px] text-ink/55">
                Member since {seller.joinedAt ? new Date(seller.joinedAt).getFullYear() : new Date().getFullYear()}
              </p>
            </div>
            <div className="shrink-0 border-l border-ink/10 pl-3 text-center">
              <p className="flex items-center justify-center gap-1 text-[10.5px] font-bold">
                <Star className="size-3 fill-ink" /> {rating.average.toFixed(1)}{" "}
                <span className="font-normal text-ink/50">({rating.count} reviews)</span>
              </p>
              <Link
                href={`/sellers/${seller.id}`}
                className="mt-1.5 inline-flex h-6 items-center gap-1 rounded-full border border-ink px-2.5 text-[9px] font-bold"
              >
                View Profile <ArrowRight className="size-2.5" />
              </Link>
            </div>
          </div>
        </section>

        {similar.length > 0 && (
          <section className="mt-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-[14.5px] font-extrabold">
                <Car className="size-4" strokeWidth={2.6} /> Similar cars
              </h2>
              {vehicle.make && (
                <Link
                  href={`/cars?q=${encodeURIComponent(vehicle.make)}`}
                  className="inline-flex items-center gap-1 text-[9.5px] font-semibold text-ink/70"
                >
                  See all <ArrowRight className="size-3" />
                </Link>
              )}
            </div>
            <div className="-mx-5 mt-3 flex snap-x gap-2.5 overflow-x-auto px-5 pb-1 no-scrollbar lg:mx-0 lg:px-0">
              {similar.map((car) => (
                <div key={car.id} className="w-[190px] shrink-0 snap-start md:w-[215px]">
                  <CarCard car={car} />
                </div>
              ))}
            </div>
          </section>
        )}

        {canManage && (
          <section className="mt-4 rounded-2xl border border-ink/10 bg-[#FAFAFA] p-3">
            <p className="text-[11px] font-extrabold">Manage this listing</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {isOwner && (
                <Link
                  href={`/cars/${vehicle.id}/edit`}
                  className="inline-flex h-11 min-w-[140px] flex-1 items-center justify-center gap-2 rounded-full border border-ink px-4 text-[12.5px] font-bold"
                >
                  <Pencil className="size-4" /> Edit listing
                </Link>
              )}
              {isOwner && (
                <button
                  onClick={() => void markSold()}
                  disabled={ownerBusy === "sold"}
                  className="inline-flex h-11 min-w-[140px] flex-1 items-center justify-center gap-2 rounded-full border border-ink px-4 text-[12.5px] font-bold disabled:opacity-50"
                >
                  {ownerBusy === "sold" ? <Loader2 className="size-4 animate-spin" /> : sold ? <TrendingUp className="size-4" /> : <BadgeCheck className="size-4" />}
                  {sold ? "Relist" : "Mark as sold"}
                </button>
              )}
              <button
                onClick={() => void deleteListing()}
                disabled={ownerBusy === "delete"}
                className="inline-flex h-11 min-w-[140px] flex-1 items-center justify-center gap-2 rounded-full border border-red-200 px-4 text-[12.5px] font-bold text-red-600 disabled:opacity-50"
              >
                {ownerBusy === "delete" ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Delete listing
              </button>
            </div>
          </section>
        )}

        {/* Buyers get the engagement strip; managers only need the actions. */}
        {!canManage && (
          <section className="mt-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-[12.5px] font-extrabold">
                <BarChart3 className="size-3.5" /> Car Stats
              </h2>
              <Link href={`/cars/${vehicle.id}/reviews`} className="inline-flex items-center gap-1 text-[9.5px] font-semibold text-ink/70">
                Reviews <ArrowRight className="size-3" />
              </Link>
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {[
                { icon: Eye, v: vehicle.views ?? 0, l: "Views" },
                { icon: MessageSquare, v: vehicle.commentsCount ?? 0, l: "Comments" },
                { icon: Heart, v: vehicle.favoritesCount ?? 0, l: "Favorites" },
                { icon: BadgeCheck, v: sold ? "Sold" : "Active", l: "Status" },
              ].map((s) => {
                const Icon = s.icon;
                return (
                  <div key={s.l} className="rounded-xl bg-[#F2F2F3] px-1 py-2 text-center">
                    <Icon className="mx-auto size-3.5" strokeWidth={2} />
                    <p className="mt-1 text-[12px] font-extrabold leading-none">{s.v}</p>
                    <p className="mt-0.5 text-[8px] text-ink/55">{s.l}</p>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <CommentsSection
          vehicleId={vehicle.id}
          initialCount={vehicle.commentsCount ?? 0}
          onCountChange={(count) =>
            setDetail((prev) => (prev ? { ...prev, vehicle: { ...prev.vehicle, commentsCount: count } } : prev))
          }
        />

        {!isOwner && (
          <button
            onClick={() => setReportOpen(true)}
            className="mt-4 inline-flex items-center gap-1.5 px-1 text-[10px] font-semibold text-ink/45 underline-offset-2 hover:underline"
          >
            <Flag className="size-3" /> Report this listing
          </button>
        )}

        <div className="h-4" />
      </div>

      {!isOwner && (
        <div className="fixed bottom-0 left-1/2 z-30 w-full max-w-[460px] -translate-x-1/2 border-t border-ink/10 bg-white px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 lg:hidden">
          {seller.phone ? (
            <a
              href={waLink(seller.phone, message)}
              target="_blank"
              rel="noreferrer"
              className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[14px] font-bold text-white"
            >
              <MessageCircle className="size-5" strokeWidth={2.2} /> Contact Seller
            </a>
          ) : (
            <button
              onClick={() => flash("This seller hasn't added a phone number yet.")}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[14px] font-bold text-white"
            >
              <MessageCircle className="size-5" strokeWidth={2.2} /> Contact Seller
            </button>
          )}
        </div>
      )}

      {full && images.length > 0 && (
        <PhotoStory
          images={images}
          start={idx}
          sellerName={seller.name}
          sellerAvatar={seller.avatarUrl}
          posted={timeAgo(vehicle.createdAt)}
          liked={liked}
          onLike={() => void toggleFavorite()}
          onShare={() => void share()}
          onClose={(last) => {
            setIdx(last);
            setFull(false);
          }}
        />
      )}

      {reportOpen && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-black/50 md:place-items-center md:p-6" onClick={() => setReportOpen(false)}>
          <div className="w-full max-w-[460px] rounded-t-3xl bg-white p-5 pb-8 sm:mx-auto md:max-w-[560px] md:rounded-3xl md:p-7" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-extrabold">Report this listing</h3>
              <button aria-label="Close report dialog" onClick={() => setReportOpen(false)} className="grid size-8 place-items-center rounded-full bg-black/5">
                <X className="size-4" />
              </button>
            </div>
            <p className="mt-1 text-[10.5px] text-ink/55">Reports go to the Kigali Car&apos;s Trade moderators.</p>
            <div className="mt-3 space-y-1">
              {REPORT_REASONS.map((reason) => (
                <button
                  key={reason}
                  onClick={() => setReportReason(reason)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[11px] font-medium ${
                    reportReason === reason ? "bg-[#F1F1F2] font-bold" : "hover:bg-black/[0.03]"
                  }`}
                >
                  {reason}
                  {reportReason === reason && <span className="size-1.5 rounded-full bg-ink" />}
                </button>
              ))}
            </div>
            <button
              onClick={() => void submitReport()}
              disabled={reportBusy}
              className="mt-4 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-ink text-[11.5px] font-bold text-white disabled:opacity-60"
            >
              {reportBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Flag className="size-3.5" />} Send report
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
