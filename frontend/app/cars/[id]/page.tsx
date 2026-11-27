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
import { CommentsSection } from "@/components/comments";
import { api, ApiError, isOffline } from "@/lib/api";
import { demoVehicleDetail } from "@/lib/demo";
import { useAuth } from "@/lib/auth";
import { formatKm, formatRwf, waLink } from "@/lib/format";
import type { VehicleDetail } from "@/lib/types";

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
  const [detail, setDetail] = useState<VehicleDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [idx, setIdx] = useState(0);
  const [photoDir, setPhotoDir] = useState<1 | -1>(1);
  const [full, setFull] = useState(false);
  const [liked, setLiked] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeOk, setNoticeOk] = useState(false);
  const [offline, setOffline] = useState(false);
  const [ownerBusy, setOwnerBusy] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]!);
  const [reportBusy, setReportBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .vehicle(id)
      .then(({ data }) => {
        if (!active) return;
        setDetail(data);
        setLiked(data.isFavorite);
        setNotFound(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isOffline(err)) {
          const demo = demoVehicleDetail(id);
          if (demo) {
            setDetail(demo);
            setOffline(true);
          } else setNotFound(true);
        } else if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
        }
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!full) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setFull(false);
      if (e.key === "ArrowRight") {
        setPhotoDir(1);
        setIdx((i) => (i + 1) % Math.max(detail?.vehicle.images.length ?? 1, 1));
      }
      if (e.key === "ArrowLeft") {
        setPhotoDir(-1);
        setIdx((i) => (i - 1 + Math.max(detail?.vehicle.images.length ?? 1, 1)) % Math.max(detail?.vehicle.images.length ?? 1, 1));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full, detail]);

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
  const name = `${vehicle.make} ${vehicle.model}`;
  const images = vehicle.images;
  const showPhoto = (next: number) => {
    setPhotoDir(next >= idx ? 1 : -1);
    setIdx(next);
  };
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
    if (offline) {
      flash("The API is offline, so favourites are unavailable right now.");
      return;
    }
    if (!user) {
      router.push(`/login?redirect=${encodeURIComponent(`/cars/${vehicle.id}`)}`);
      return;
    }
    try {
      if (liked) await api.removeFavorite(vehicle.id);
      else await api.addFavorite(vehicle.id);
      setLiked(!liked);
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              isFavorite: !liked,
              vehicle: {
                ...prev.vehicle,
                favoritesCount: Math.max(0, (prev.vehicle.favoritesCount ?? 0) + (liked ? -1 : 1)),
              },
            }
          : prev,
      );
      flash(liked ? "Removed from favourites" : "Saved to favourites", true);
    } catch {
      flash("Could not update your favourites");
    }
  }

  async function messageSeller() {
    if (offline) {
      flash("The API is offline, so messaging is unavailable");
      return;
    }
    if (!user) {
      router.push(`/login?redirect=${encodeURIComponent(`/cars/${vehicle.id}`)}`);
      return;
    }
    try {
      const { data } = await api.startConversation(vehicle.id);
      router.push(`/messages?c=${data.id}`);
    } catch (err) {
      flash(
        err instanceof ApiError && err.status === 400
          ? "This is your own listing — buyers will message you here."
          : "Could not start the conversation",
      );
    }
  }

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      flash("Link copied to clipboard", true);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      try {
        const area = document.createElement("textarea");
        area.value = url;
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        document.body.removeChild(area);
        flash("Link copied to clipboard", true);
      } catch {
        flash("Could not share this listing");
      }
    }
  }

  async function markSold() {
    if (!window.confirm(sold ? "Relist this car as active?" : "Mark this car as sold?")) return;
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
    if (!window.confirm("Delete this listing permanently? This cannot be undone.")) return;
    setOwnerBusy("delete");
    try {
      await api.deleteVehicle(vehicle.id);
      router.push("/cars?mine=true");
    } catch {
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

  const message = `Hello, I'm interested in your ${vehicle.year} ${name} on Kigali Car's Trade.`;

  return (
    <main className="app-column relative bg-white pb-28">
      <div className="relative bg-ink">
        {images[idx] ? (
          <button onClick={() => setFull(true)} className="block w-full" aria-label="View photo full screen">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={images[idx]!.url} alt={name} className="aspect-[4/3] w-full object-cover" />
          </button>
        ) : (
          <div className="grid aspect-[4/3] place-items-center text-white/40">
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

      <div className="px-5 pt-4">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-[27px] font-extrabold leading-tight tracking-[-0.035em]">{name}</h1>
          {seller.verified && (
            <span className="mt-1.5 inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F0F0F1] px-2.5 py-1 text-[9.5px] font-bold">
              <BadgeCheck className="size-3.5" strokeWidth={2.4} /> Verified Seller
            </span>
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] font-medium text-ink/70">
          <span className="inline-flex items-center gap-1">
            <Calendar className="size-3.5" /> {vehicle.year}
          </span>
          {vehicle.fuel && (
            <>
              <span className="h-3 w-px bg-ink/20" />
              <span className="inline-flex items-center gap-1">
                <Fuel className="size-3.5" /> {vehicle.fuel}
              </span>
            </>
          )}
          {vehicle.transmission && (
            <>
              <span className="h-3 w-px bg-ink/20" />
              <span className="inline-flex items-center gap-1">
                <Settings2 className="size-3.5" /> {vehicle.transmission}
              </span>
            </>
          )}
          <span className="h-3 w-px bg-ink/20" />
          <span className="inline-flex items-center gap-1">
            <MapPin className="size-3.5" /> {vehicle.location ?? "Kigali"}
          </span>
        </div>

        <p className="mt-2.5 text-[26px] font-extrabold tracking-[-0.03em]">{formatRwf(vehicle.priceRwf)}</p>
        {sold && (
          <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-[9.5px] font-bold text-white">
            Sold
          </p>
        )}

        <div className="mt-3 grid grid-cols-[1.35fr_1fr] gap-2.5">
          {seller.phone ? (
            <a
              href={waLink(seller.phone, message)}
              target="_blank"
              rel="noreferrer"
              onClick={() => void api.recordContact(vehicle.id, "whatsapp").catch(() => undefined)}
              className="flex h-11 items-center justify-center gap-2 rounded-full bg-ink text-[12.5px] font-bold text-white"
            >
              <MessageCircle className="size-4" strokeWidth={2.2} /> Chat on WhatsApp
            </a>
          ) : (
            <button onClick={() => void messageSeller()} className="flex h-11 items-center justify-center gap-2 rounded-full bg-ink text-[12.5px] font-bold text-white">
              <MessageCircle className="size-4" strokeWidth={2.2} /> Message Seller
            </button>
          )}
          {seller.phone ? (
            <a
              href={`tel:${seller.phone}`}
              onClick={() => void api.recordContact(vehicle.id, "call").catch(() => undefined)}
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
        {!isOwner && (
          <button
            onClick={() => void messageSeller()}
            className="mt-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-[#F2F2F3] text-[11px] font-bold"
          >
            <MessageCircle className="size-3.5" /> Message seller in the app
          </button>
        )}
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
                      <p className="truncate text-[10px] font-bold">{h.v}</p>
                      <p className="truncate text-[8.5px] text-ink/55">{h.l}</p>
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

        {canManage && (
          <section className="mt-4 rounded-2xl border border-ink/10 bg-[#FAFAFA] p-3">
            <p className="text-[11px] font-extrabold">Manage this listing</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {isOwner && (
                <Link
                  href={`/cars/${vehicle.id}/edit`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-ink px-3 text-[10px] font-bold"
                >
                  <Pencil className="size-3" /> Edit listing
                </Link>
              )}
              {isOwner && (
                <button
                  onClick={() => void markSold()}
                  disabled={ownerBusy === "sold"}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-ink px-3 text-[10px] font-bold disabled:opacity-50"
                >
                  {ownerBusy === "sold" ? <Loader2 className="size-3 animate-spin" /> : sold ? <TrendingUp className="size-3" /> : <BadgeCheck className="size-3" />}
                  {sold ? "Relist" : "Mark as sold"}
                </button>
              )}
              <button
                onClick={() => void deleteListing()}
                disabled={ownerBusy === "delete"}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-red-200 px-3 text-[10px] font-bold text-red-600 disabled:opacity-50"
              >
                {ownerBusy === "delete" ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />} Delete listing
              </button>
            </div>
          </section>
        )}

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

      <div className="fixed bottom-0 left-1/2 z-30 w-full max-w-[460px] -translate-x-1/2 border-t border-ink/10 bg-white px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
        <button
          onClick={() => (isOwner ? router.push("/messages") : void messageSeller())}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[14px] font-bold text-white"
        >
          <Car className="size-5" strokeWidth={2.2} /> {isOwner ? "View buyer messages" : "Contact Seller"}
        </button>
      </div>

      {full && images[idx] && (
        <div className="fixed inset-0 z-50 flex flex-col bg-ink/95 backdrop-blur" onClick={() => setFull(false)}>
          <div className="flex items-center justify-between px-4 pb-2 pt-[max(16px,env(safe-area-inset-top))] text-white">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold">
              <Camera className="size-3.5" /> {idx + 1} / {images.length}
            </span>
            <button aria-label="Close" className="grid size-10 place-items-center rounded-full bg-white/15 text-white">
              <X className="size-5" />
            </button>
          </div>

          <div className="relative flex min-h-0 flex-1 items-center justify-center px-3" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={`${idx}-${images[idx]!.url}`}
              src={images[idx]!.url}
              alt={name}
              className={`max-h-full max-w-full rounded-2xl object-contain ${
                photoDir === 1 ? "photo-in-next" : "photo-in-prev"
              }`}
            />
            {images.length > 1 && (
              <>
                <button
                  onClick={() => showPhoto((idx - 1 + images.length) % images.length)}
                  aria-label="Previous photo"
                  className="absolute left-2 grid size-10 place-items-center rounded-full bg-black/50 text-white backdrop-blur"
                >
                  <ArrowLeft className="size-5" />
                </button>
                <button
                  onClick={() => showPhoto((idx + 1) % images.length)}
                  aria-label="Next photo"
                  className="absolute right-2 grid size-10 place-items-center rounded-full bg-black/50 text-white backdrop-blur"
                >
                  <ArrowRight className="size-5" />
                </button>
              </>
            )}
          </div>

          {images.length > 1 && (
            <div
              className="flex gap-2 overflow-x-auto px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 no-scrollbar"
              onClick={(e) => e.stopPropagation()}
            >
              {images.map((img, i) => (
                <button
                  key={`preview-${img.url}-${i}`}
                  onClick={() => showPhoto(i)}
                  aria-label={`Preview photo ${i + 1}`}
                  aria-current={i === idx}
                  className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 ${
                    i === idx ? "border-white" : "border-white/25 opacity-70"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                  <span className="absolute bottom-0.5 right-0.5 grid size-4 place-items-center rounded-full bg-black/70 text-[8px] font-bold text-white">
                    {i + 1}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {reportOpen && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-black/50" onClick={() => setReportOpen(false)}>
          <div className="w-full max-w-[460px] rounded-t-3xl bg-white p-5 pb-8 sm:mx-auto" onClick={(e) => e.stopPropagation()}>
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
