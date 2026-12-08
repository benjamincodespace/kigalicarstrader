"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Calendar, Car, Loader2, MoreHorizontal, Trash2, X } from "lucide-react";
import { useState } from "react";
import { ApiError, api, deleteMessage, isAlreadyDeleted, isOffline } from "@/lib/api";
import { BrokenPhoto } from "@/components/broken-photo";
import { CarOptionsSheet } from "@/components/car-options-sheet";
import { useAuth } from "@/lib/auth";
import { saveLocalDislike } from "@/lib/dislikes";
import { useCurrency } from "@/lib/currency";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { carName } from "@/lib/format";
import { prefetchVehicle } from "@/lib/prefetch";
import { recordClick } from "@/lib/profile";
import { recordFeedback, recordView } from "@/lib/recommender";
import type { Vehicle } from "@/lib/types";

const dislikeReasons: MessageKey[] = [
  "car.reason.expensive",
  "car.reason.old",
  "car.reason.far",
  "car.reason.sold",
  "car.reason.style",
];

export function CarCard({
  car,
  onRemove,
  wide = false,
  showDescription = false,
  showOptions = false,
}: {
  car: Vehicle;
  /** Called once the card has animated away, so the list can drop it. */
  onRemove?: (id: string) => void;
  /** Full-width single-column layout: edge-to-edge photo, details and button below. */
  wide?: boolean;
  /** Show the listing description under the price with a more/less toggle. */
  showDescription?: boolean;
  /** Show the "More options" dots beside the details button. */
  showOptions?: boolean;
}) {
  const { user } = useAuth();
  const { formatPrice } = useCurrency();
  const { t } = useI18n();
  const [sheet, setSheet] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [gone, setGone] = useState(false);
  // Administrators remove listings for good, photos included, instead of hiding them.
  const isAdmin = user?.role === "admin";
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  // A photo that fails to load (slow mobile data, storage unreachable) falls
  // back to the same placeholder as a listing with no photo, instead of the
  // browser's broken-image icon with the car's name beside it.
  const [photoBroken, setPhotoBroken] = useState(false);

  // New cars are green, used cars are blue, anything else keeps the neutral ink badge.
  const conditionKey = (car.condition || "").toLowerCase();
  const conditionTone = conditionKey === "new" ? "bg-green-600" : conditionKey === "used" ? "bg-blue-600" : "bg-ink";
  // One-line caption: anything longer is cut with an ellipsis, no toggle.
  const description = car.description?.trim() ?? "";

  function openDislike(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setError("");
    setSheet(true);
  }

  function openDelete(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setDeleteError("");
    setConfirmDelete(true);
  }

  /** Deletes the listing: the API drops the car, its photos and the rows that point at it. */
  async function deleteCar() {
    setDeleting(true);
    setDeleteError("");
    try {
      await api.deleteVehicle(car.id);
      setConfirmDelete(false);
      setGone(true);
    } catch (err) {
      // A card can outlive its listing (another tab, the admin dashboard, the
      // expiry sweep). Then there is nothing left to delete, which is the result
      // the button asked for — report a failure and the retry never succeeds.
      if (isAlreadyDeleted(err)) {
        setConfirmDelete(false);
        setGone(true);
        return;
      }
      setDeleteError(deleteMessage(err, t("car.deleteFailed")));
      setDeleting(false);
    }
  }

  async function submitDislike() {
    setBusy(true);
    setError("");
    const text = reason.trim();

    // Guests can hide a car too: it is kept on this device and trains the
    // local recommender, with no login redirect.
    if (!user) {
      saveLocalDislike(car, text);
      recordFeedback(car, 0, 3);
      setBusy(false);
      setSheet(false);
      setGone(true);
      return;
    }

    try {
      await api.addDislike(car.id, text);
    } catch (err) {
      // The API may be unreachable, or an older deployment may not have the
      // dislikes endpoints yet. Either way keep the car on this device so the
      // buyer still gets the list they just added to; a real rejection (bad id,
      // signed out) keeps the card so they can retry.
      const unavailable = isOffline(err) || (err instanceof ApiError && err.status === 404);
      if (!unavailable) {
        setError(t("car.saveFailed"));
        setBusy(false);
        return;
      }
      saveLocalDislike(car, text);
    }
    recordFeedback(car, 0, 3);
    setBusy(false);
    setSheet(false);
    setGone(true);
  }

  const details = (
    <>
      <h3
        className={`truncate font-extrabold leading-tight tracking-[-0.01em] ${
          wide ? "text-[17px] md:text-[19px]" : "text-[13.5px] md:text-[15px]"
        }`}
      >
        {carName(car.make, car.model)}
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
        {formatPrice(car.priceRwf)}
      </p>
      {showDescription && description && (
        <p
          className={`mb-1.5 mt-1 truncate leading-snug text-ink/60 ${
            wide ? "text-[10.5px] md:text-[11.5px]" : "text-[9.5px] md:text-[10.5px]"
          }`}
        >
          {description}
        </p>
      )}
      <span className="mt-auto flex items-center gap-1.5">
        <span
          className={`flex flex-1 items-center justify-center gap-1 rounded-full border border-ink font-bold ${
            wide ? "h-10 text-[12px] md:h-11 md:text-[13px]" : "h-7 text-[9.5px] md:h-8 md:text-[10.5px]"
          }`}
        >
          {t("car.viewDetails")} <ArrowRight className={wide ? "size-3.5" : "size-3"} />
        </span>
        {showOptions && (
          <button
            type="button"
            aria-label={t("options.title")}
            title={t("options.title")}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setOptionsOpen(true);
            }}
            className={`grid shrink-0 place-items-center rounded-full border border-ink/25 text-ink/70 transition hover:bg-ink/5 active:scale-95 ${
              wide ? "size-10 md:size-11" : "size-7 md:size-8"
            }`}
          >
            <MoreHorizontal className={wide ? "size-5" : "size-4"} strokeWidth={2.4} />
          </button>
        )}
      </span>
    </>
  );

  return (
    <>
      <AnimatePresence onExitComplete={() => onRemove?.(car.id)}>
        {!gone && (
          <motion.div
            key="card"
            layout
            initial={false}
            data-car-id={car.id}
            exit={{ opacity: 0, scale: 0.9, y: -12, height: 0, marginTop: 0, marginBottom: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="h-full overflow-hidden"
          >
            <Link
              href={`/cars/${car.id}`}
              onClick={() => {
                recordView(car);
                // The impression worked: stop holding it against this listing.
                recordClick(car.id);
              }}
              onPointerEnter={() => void prefetchVehicle(car.id)}
              onPointerDown={() => void prefetchVehicle(car.id)}
              onFocus={() => void prefetchVehicle(car.id)}
              className={`group relative flex h-full flex-col overflow-hidden border border-black/[0.06] bg-white text-ink shadow-[0_2px_10px_rgba(0,0,0,0.06)] transition hover:shadow-[0_8px_24px_rgba(0,0,0,0.1)] ${
                wide ? "rounded-none md:rounded-2xl" : "rounded-2xl"
              }`}
            >
              {/* Only a new car is called out; "used" is the norm here, so it
                  would just be a badge on every card. */}
              {conditionKey === "new" && (
                <span
                  className={`absolute left-2.5 top-2.5 z-10 rounded-full px-2.5 py-0.5 text-[10px] font-bold capitalize text-white shadow-sm ${conditionTone}`}
                >
                  {t("car.new")}
                </span>
              )}
              {isAdmin ? (
                <button
                  type="button"
                  aria-label={t("car.deleteAria", { car: carName(car.make, car.model) })}
                  title={t("car.delete")}
                  onClick={openDelete}
                  className="absolute right-2 top-2 z-10 grid size-7 place-items-center rounded-full bg-white/85 text-red-600 backdrop-blur-sm transition hover:bg-red-600 hover:text-white"
                >
                  <Trash2 className="size-4" strokeWidth={2.2} />
                </button>
              ) : (
                <button
                  type="button"
                  aria-label={t("car.notInterestedIn", { car: carName(car.make, car.model) })}
                  title={t("car.notInterested")}
                  onClick={openDislike}
                  className="absolute right-2 top-2 z-10 grid size-7 place-items-center rounded-full bg-white/85 text-ink/70 backdrop-blur-sm transition hover:bg-ink/10"
                >
                  <X className="size-4" strokeWidth={2.4} />
                </button>
              )}

              <div
                className={`relative w-full overflow-hidden bg-muted ${
                  wide ? "aspect-[16/9] rounded-none md:aspect-[2/1]" : "aspect-[4/3]"
                }`}
              >
                {car.images[0] && !photoBroken ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={car.images[0].url}
                    alt={carName(car.make, car.model)}
                    loading="lazy"
                    onError={() => setPhotoBroken(true)}
                    className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                  />
                ) : photoBroken ? (
                  <BrokenPhoto className="absolute inset-0" />
                ) : (
                  <div className="flex h-full items-center justify-center text-ink/40">
                    <Car className="size-8" />
                  </div>
                )}
              </div>

              {/* The photo runs to the card edges; only the text below it keeps
                  the padding, so no white band is left around the image. */}
              <div
                className={
                  wide
                    ? "flex flex-1 flex-col px-3 pb-3 pt-2.5 md:px-4 md:pb-4 md:pt-3"
                    : "flex flex-1 flex-col px-2.5 pb-2.5 pt-2 md:px-3.5"
                }
              >
                {details}
              </div>
            </Link>
          </motion.div>
        )}
      </AnimatePresence>

      <CarOptionsSheet
        car={car}
        open={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        onDeleted={() => setGone(true)}
      />

      {confirmDelete && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 backdrop-blur-sm md:items-center md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={t("car.deleteTitle")}
          onClick={() => !deleting && setConfirmDelete(false)}
        >
          <motion.div
            initial={{ y: 48, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[430px] rounded-t-[26px] border border-white/15 bg-[#131313]/90 p-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] text-white shadow-[0_-12px_48px_rgba(0,0,0,0.55)] backdrop-blur-2xl md:rounded-[26px] md:pb-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[9.5px] font-semibold uppercase tracking-[0.18em] text-white/45">{t("car.delete")}</p>
                <h3 className="mt-1 truncate text-[16px] font-extrabold">
                  {carName(car.make, car.model)}
                </h3>
              </div>
              <button
                type="button"
                aria-label={t("car.close")}
                onClick={() => !deleting && setConfirmDelete(false)}
                className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10"
              >
                <X className="size-4" />
              </button>
            </div>

            <p className="mt-2 text-[11.5px] leading-snug text-white/60">{t("car.deleteBody")}</p>

            {deleteError && (
              <p role="alert" className="mt-2 text-[10.5px] font-medium text-red-400">
                {deleteError}
              </p>
            )}

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                disabled={deleting}
                className="h-10 flex-1 rounded-full border border-white/25 text-[11.5px] font-bold disabled:opacity-50"
              >
                {t("car.deleteNo")}
              </button>
              <button
                type="button"
                onClick={() => void deleteCar()}
                disabled={deleting}
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-red-600 text-[11.5px] font-bold text-white disabled:opacity-60"
              >
                {deleting ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" strokeWidth={2.4} />}
                {t("car.deleteYes")}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {sheet && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 backdrop-blur-sm md:items-center md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={t("car.whyTitle")}
          onClick={() => !busy && setSheet(false)}
        >
          <motion.div
            initial={{ y: 48, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[430px] rounded-t-[26px] border border-white/15 bg-[#131313]/90 p-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] text-white shadow-[0_-12px_48px_rgba(0,0,0,0.55)] backdrop-blur-2xl md:rounded-[26px] md:pb-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[9.5px] font-semibold uppercase tracking-[0.18em] text-white/45">{t("car.notInterested")}</p>
                <h3 className="mt-1 truncate text-[16px] font-extrabold">
                  {carName(car.make, car.model)}
                </h3>
              </div>
              <button
                type="button"
                aria-label={t("car.close")}
                onClick={() => !busy && setSheet(false)}
                className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10"
              >
                <X className="size-4" />
              </button>
            </div>

            <p className="mt-2 text-[11.5px] leading-snug text-white/60">
              {t("car.whyBody")}
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {dislikeReasons.map((key) => {
                const label = t(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setReason((prev) => (prev === label ? "" : label))}
                    className={`rounded-full border px-3 py-1.5 text-[10.5px] font-semibold transition ${
                      reason === label ? "border-white bg-white text-ink" : "border-white/25 text-white/80 hover:border-white/60"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={300}
              placeholder={t("car.orReason")}
              aria-label={t("car.reasonLabel")}
              className="mt-3 w-full resize-none rounded-2xl border border-white/15 bg-white/[0.06] p-3 text-[11.5px] outline-none placeholder:text-white/35 focus:border-white/40"
            />

            {error && (
              <p role="alert" className="mt-2 text-[10.5px] font-medium text-red-400">
                {error}
              </p>
            )}

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setSheet(false)}
                disabled={busy}
                className="h-10 flex-1 rounded-full border border-white/25 text-[11.5px] font-bold disabled:opacity-50"
              >
                {t("car.keep")}
              </button>
              <button
                type="button"
                onClick={() => void submitDislike()}
                disabled={busy}
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-white text-[11.5px] font-bold text-ink disabled:opacity-60"
              >
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" strokeWidth={2.6} />}
                {t("car.remove")}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </>
  );
}
