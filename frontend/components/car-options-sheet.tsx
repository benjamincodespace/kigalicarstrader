"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, type Variants } from "framer-motion";
import {
  Bookmark,
  Check,
  ChevronRight,
  Flag,
  Frown,
  Info,
  Loader2,
  MessageSquareWarning,
  MoreHorizontal,
  Pencil,
  Plus,
  Share2,
  ThumbsDown,
  Trash2,
  X,
} from "lucide-react";
import { api, deleteMessage, isAlreadyDeleted } from "@/lib/api";
import {
  bumpWeights,
  type CarActions,
  carSignature,
  carTopics,
  cachedSellerName,
  readCarActions,
  rememberSellerName,
  toggleValue,
  updateCarActions,
} from "@/lib/car-actions";
import { useAuth } from "@/lib/auth";
import { useCurrency } from "@/lib/currency";
import { useI18n } from "@/lib/i18n";
import { carName } from "@/lib/format";
import { recordFeedback } from "@/lib/recommender";
import { sharePage } from "@/lib/share";
import type { Vehicle } from "@/lib/types";

const list: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.035, delayChildren: 0.05 } },
};

const row: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 420, damping: 34 } },
};

/**
 * The Google-style "More options" sheet on the home feed. Every choice is
 * stored on this device and feeds the home ranking algorithm.
 */
export function CarOptionsSheet({
  car,
  open,
  onClose,
  onDeleted,
}: {
  car: Vehicle;
  open: boolean;
  onClose: () => void;
  /** Called after an administrator deletes the listing, so its card can go. */
  onDeleted?: () => void;
}) {
  const { t } = useI18n();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const { format, formatPrice } = useCurrency();
  const [actions, setActions] = useState<CarActions>(() => readCarActions());
  const [seller, setSeller] = useState(() => cachedSellerName(car.sellerId));
  const [topicsOpen, setTopicsOpen] = useState(false);
  const [priceOpen, setPriceOpen] = useState(false);
  const [price, setPrice] = useState("");
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  const [shared, setShared] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    if (!open) return;
    setActions(readCarActions());
    setTopicsOpen(false);
    setPriceOpen(false);
    setPrice("");
    setFeedbackOpen(false);
    setAboutOpen(false);
    setNote("");
    setSent(false);
    setShared(false);
    setDeleteOpen(false);
    setDeleting(false);
    setDeleteError("");

    const cached = cachedSellerName(car.sellerId);
    setSeller(cached);
    if (cached) return;
    let active = true;
    api
      .user(car.sellerId)
      .then(({ data }) => {
        if (!active) return;
        setSeller(data.name);
        rememberSellerName(car.sellerId, data.name);
      })
      .catch(() => {
        /* the row falls back to a generic "this seller" label */
      });
    return () => {
      active = false;
    };
  }, [open, car.sellerId]);

  const change = (update: (current: CarActions) => CarActions) => setActions(updateCarActions(update));

  const signature = carSignature(car);
  const sellerLabel = seller || t("options.sellerFallback");
  const muted = new Set(actions.mutedTopics);
  const savedPrice = actions.priceInterest.find((row) => row.vehicleId === car.id)?.priceRwf;
  const favoriteSeller = actions.favoriteSellers.includes(car.sellerId);
  const saved = actions.saved.includes(car.id);
  const reported = actions.reported.includes(car.id);
  const lessLike = actions.lessLike.includes(signature);

  async function share() {
    const outcome = await sharePage({
      path: `/cars/${car.id}`,
      title: `${[car.year > 0 ? car.year : null, carName(car.make, car.model)].filter(Boolean).join(" ")} · ${formatPrice(car.priceRwf)}`,
      text: `Check out this ${[car.year > 0 ? car.year : null, carName(car.make, car.model)].filter(Boolean).join(" ")} on Kigali Car's Trade — ${format(
        car.priceRwf,
      )}.`,
      image: car.images[0]?.url,
    });
    if (outcome === "shared") {
      recordFeedback(car, 1, 1.2);
      onClose();
    } else if (outcome === "copied") {
      recordFeedback(car, 1, 1.2);
      setShared(true);
    }
  }

  /** Administrator-only: removes the listing with its Cloudinary photos and rows. */
  async function deleteCar() {
    setDeleting(true);
    setDeleteError("");
    try {
      await api.deleteVehicle(car.id);
      onClose();
      onDeleted?.();
    } catch (err) {
      // Already deleted elsewhere: close the sheet instead of offering a retry
      // that can only fail again.
      if (isAlreadyDeleted(err)) {
        onClose();
        onDeleted?.();
        return;
      }
      setDeleteError(deleteMessage(err, t("options.deleteFailed")));
      setDeleting(false);
    }
  }

  const iconClass = "size-5 shrink-0 text-ink/75";
  const rowClass =
    "flex w-full items-center gap-3.5 px-5 py-3.5 text-left text-[13px] font-semibold text-ink transition active:bg-white/40";

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[75] flex items-end justify-center bg-black/60 backdrop-blur-sm md:items-center md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={t("options.title")}
          onClick={onClose}
        >
          <motion.div
            initial={{ y: "100%", opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: "100%", opacity: 0, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 320, damping: 30, mass: 0.85 }}
            onClick={(event) => event.stopPropagation()}
            variants={list}
            className="w-full max-w-[470px] overflow-hidden rounded-t-[26px] border border-white/60 bg-[#f6f6f6] text-ink shadow-[0_-14px_48px_rgba(0,0,0,0.45)] md:rounded-[26px]"
          >
            <div className="flex items-center justify-between px-5 pb-3 pt-5">
              <h2 className="flex items-center gap-2 text-[19px] font-extrabold tracking-[-0.02em]">
                <MoreHorizontal className="size-5 text-ink/50" strokeWidth={2.2} />
                {t("options.title")}
              </h2>
              <button
                type="button"
                aria-label={t("car.close")}
                onClick={onClose}
                className="grid size-9 place-items-center rounded-full text-ink transition hover:bg-ink/10"
              >
                <X className="size-5" strokeWidth={2.2} />
              </button>
            </div>
            <div className="h-px bg-ink/15" />

            <div className="max-h-[76dvh] overflow-y-auto overscroll-contain pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {isAdmin && (
                <>
                  <motion.div variants={row}>
                    <Link href={`/cars/${car.id}/edit`} onClick={onClose} className={rowClass}>
                      <Pencil className={iconClass} strokeWidth={1.9} />
                      <span className="flex-1">
                        {t("options.edit")}
                        <span className="mt-0.5 block text-[11px] font-medium text-ink/55">
                          {t("options.editHint")}
                        </span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-ink/70" strokeWidth={2.4} />
                    </Link>
                  </motion.div>

                  <motion.div variants={row}>
                    <button
                      type="button"
                      aria-expanded={deleteOpen}
                      onClick={() => {
                        setDeleteError("");
                        setDeleteOpen((value) => !value);
                      }}
                      className={`${rowClass} text-red-600`}
                    >
                      <Trash2 className="size-5 shrink-0 text-red-600" strokeWidth={1.9} />
                      <span className="flex-1">
                        {t("options.delete")}
                        <span className="mt-0.5 block text-[11px] font-medium text-ink/55">
                          {t("options.deleteHint")}
                        </span>
                      </span>
                      <ChevronRight
                        className={`size-4 shrink-0 text-red-600/70 transition-transform ${deleteOpen ? "rotate-90" : ""}`}
                        strokeWidth={2.4}
                      />
                    </button>
                    {deleteOpen && (
                      <div className="px-5 pb-3">
                        <p className="text-[11.5px] leading-snug text-ink/60">{t("options.deleteConfirm")}</p>
                        {deleteError && (
                          <p role="alert" className="mt-1 text-[10.5px] font-medium text-red-600">
                            {deleteError}
                          </p>
                        )}
                        <div className="mt-2 flex gap-2">
                          <button
                            type="button"
                            onClick={() => setDeleteOpen(false)}
                            disabled={deleting}
                            className="h-9 flex-1 rounded-full border border-ink/20 text-[11.5px] font-bold disabled:opacity-50"
                          >
                            {t("options.deleteNo")}
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteCar()}
                            disabled={deleting}
                            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-red-600 text-[11.5px] font-bold text-white disabled:opacity-60"
                          >
                            {deleting ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="size-3.5" strokeWidth={2.4} />
                            )}
                            {t("options.deleteYes")}
                          </button>
                        </div>
                      </div>
                    )}
                  </motion.div>

                  <div className="mx-5 h-px bg-ink/10" />
                </>
              )}

              {/* Administrators manage the car; the buyer preferences stay hidden. */}
              {!isAdmin && (
                <>
                <motion.button
                  variants={row}
                  type="button"
                  onClick={() => {
                    const adding = !lessLike;
                    change((current) => {
                      const next = { ...current, lessLike: toggleValue(current.lessLike, signature) };
                      return bumpWeights(next, car, adding ? -2.5 : 2.5);
                    });
                    recordFeedback(car, adding ? 0 : 1, adding ? 2.5 : 1);
                  }}
                  className={rowClass}
                >
                  <Frown className={iconClass} strokeWidth={1.9} />
                  <span className="flex-1">{t("options.less")}</span>
                  {lessLike && <Check className="size-4 text-green-600" strokeWidth={2.6} />}
                </motion.button>

                <motion.button
                  variants={row}
                  type="button"
                  aria-expanded={topicsOpen}
                  onClick={() => setTopicsOpen((value) => !value)}
                  className={rowClass}
                >
                  <Frown className={iconClass} strokeWidth={1.9} />
                  <span className="flex-1">
                    {t("options.topic")}
                    <span className="mt-0.5 block truncate text-[11px] font-medium text-ink/55">
                      {carTopics(car)
                        .map((topic) => topic.label)
                        .filter((label, index, all) => all.indexOf(label) === index)
                        .join(", ")}
                    </span>
                  </span>
                  <ChevronRight
                    className={`size-4 shrink-0 text-ink/70 transition-transform ${topicsOpen ? "rotate-90" : ""}`}
                    strokeWidth={2.4}
                  />
                </motion.button>

                {topicsOpen && (
                  <div className="flex flex-wrap gap-1.5 px-5 pb-3">
                    {carTopics(car).map((topic) => {
                      const active = muted.has(topic.key);
                      return (
                        <button
                          key={topic.key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            change((current) => {
                              const next = {
                                ...current,
                                mutedTopics: toggleValue(current.mutedTopics, topic.key),
                              };
                              return bumpWeights(next, car, active ? 3 : -3, [topic.key]);
                            });
                            recordFeedback(car, active ? 1 : 0, active ? 0.8 : 3);
                          }}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                            active ? "border-ink bg-ink text-white" : "border-ink/25 text-ink/70"
                          }`}
                        >
                          {topic.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                <motion.div variants={row}>
                  <button
                    type="button"
                    aria-expanded={priceOpen}
                    onClick={() => setPriceOpen((value) => !value)}
                    className={rowClass}
                  >
                    <ThumbsDown className={iconClass} strokeWidth={1.9} />
                    <span className="flex-1">
                      {savedPrice ? t("options.priceSaved", { price: format(savedPrice) }) : t("options.price")}
                    </span>
                    {savedPrice && <Check className="size-4 shrink-0 text-green-600" strokeWidth={2.6} />}
                    <ChevronRight
                      className={`size-4 shrink-0 text-ink/70 transition-transform ${priceOpen ? "rotate-90" : ""}`}
                      strokeWidth={2.4}
                    />
                  </button>
                  {priceOpen && (
                    <div className="px-5 pb-3">
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={price}
                          onChange={(event) => setPrice(event.target.value)}
                          placeholder={t("options.pricePlaceholder")}
                          aria-label={t("options.priceLabel")}
                          className="h-9 min-w-0 flex-1 rounded-full border border-ink/15 bg-white px-3.5 text-[12px] text-ink outline-none placeholder:text-ink/40 focus:border-ink/40"
                        />
                        <button
                          type="button"
                          disabled={!(Number(price) > 0)}
                          onClick={() => {
                            const value = Math.round(Number(price));
                            if (!(value > 0)) return;
                            change((current) => {
                              const next = {
                                ...current,
                                priceInterest: [
                                  ...current.priceInterest.filter((entry) => entry.vehicleId !== car.id),
                                  { vehicleId: car.id, priceRwf: value, createdAt: new Date().toISOString() },
                                ].slice(-200),
                              };
                              return bumpWeights(next, car, -1.5);
                            });
                            // Interested in the car, not at this price.
                            recordFeedback(car, 0.35, 1.5);
                            setPriceOpen(false);
                            setPrice("");
                          }}
                          className="h-9 shrink-0 rounded-full bg-ink px-4 text-[11.5px] font-bold text-white disabled:opacity-40"
                        >
                          {t("options.savePrice")}
                        </button>
                      </div>
                      <p className="mt-1 text-[10px] text-ink/45">
                        {t("options.priceCurrent", { price: formatPrice(car.priceRwf) })}
                      </p>
                    </div>
                  )}
                </motion.div>

                <motion.button
                  variants={row}
                  type="button"
                  onClick={() => {
                    const adding = !favoriteSeller;
                    change((current) => {
                      const next = {
                        ...current,
                        favoriteSellers: toggleValue(current.favoriteSellers, car.sellerId),
                      };
                      return bumpWeights(next, car, adding ? 1.5 : -1.5);
                    });
                    recordFeedback(car, adding ? 1 : 0, adding ? 1.5 : 0.5);
                  }}
                  className={rowClass}
                >
                  <Plus className={iconClass} strokeWidth={1.9} />
                  <span className="flex-1">
                    {favoriteSeller ? t("options.removeSeller", { seller: sellerLabel }) : t("options.addSeller", { seller: sellerLabel })}
                  </span>
                  {favoriteSeller && <Check className="size-4 text-green-600" strokeWidth={2.6} />}
                </motion.button>

                <motion.button
                  variants={row}
                  type="button"
                  onClick={() => {
                    const adding = !saved;
                    change((current) => {
                      const next = { ...current, saved: toggleValue(current.saved, car.id) };
                      return bumpWeights(next, car, adding ? 2.5 : -2.5);
                    });
                    recordFeedback(car, adding ? 1 : 0, adding ? 2.5 : 1);
                  }}
                  className={rowClass}
                >
                  <Bookmark className={iconClass} strokeWidth={1.9} fill={saved ? "currentColor" : "none"} />
                  <span className="flex-1">{saved ? t("options.saved") : t("options.save")}</span>
                  {saved && <Check className="size-4 text-green-600" strokeWidth={2.6} />}
                </motion.button>

                <motion.button
                  variants={row}
                  type="button"
                  onClick={() => {
                    const adding = !reported;
                    change((current) => {
                      const next = { ...current, reported: toggleValue(current.reported, car.id) };
                      return bumpWeights(next, car, adding ? -4 : 4);
                    });
                    recordFeedback(car, adding ? 0 : 1, adding ? 4 : 0.5);
                  }}
                  className={rowClass}
                >
                  <Flag className={iconClass} strokeWidth={1.9} />
                  <span className="flex-1">{reported ? t("options.reported") : t("options.report")}</span>
                  {reported && <Check className="size-4 text-green-600" strokeWidth={2.6} />}
                </motion.button>

                <motion.button
                  variants={row}
                  type="button"
                  aria-expanded={feedbackOpen}
                  onClick={() => setFeedbackOpen((value) => !value)}
                  className={rowClass}
                >
                  <MessageSquareWarning className={iconClass} strokeWidth={1.9} />
                  <span className="flex-1">{sent ? t("options.sent") : t("options.feedback")}</span>
                  <ChevronRight
                    className={`size-4 shrink-0 text-ink/70 transition-transform ${feedbackOpen ? "rotate-90" : ""}`}
                    strokeWidth={2.4}
                  />
                </motion.button>

                {feedbackOpen && (
                  <div className="px-5 pb-3">
                    <textarea
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      rows={3}
                      maxLength={300}
                      placeholder={t("options.feedbackPlaceholder")}
                      aria-label={t("options.feedback")}
                      className="w-full resize-none rounded-2xl border border-ink/15 bg-white p-3 text-[12px] text-ink outline-none placeholder:text-ink/40 focus:border-ink/40"
                    />
                    <button
                      type="button"
                      disabled={!note.trim()}
                      onClick={() => {
                        const body = note.trim();
                        if (!body) return;
                        change((current) => ({
                          ...current,
                          feedback: [
                            ...current.feedback,
                            { vehicleId: car.id, body, createdAt: new Date().toISOString() },
                          ].slice(-200),
                        }));
                        setNote("");
                        setSent(true);
                      }}
                      className="mt-2 h-9 rounded-full bg-ink px-4 text-[11.5px] font-bold text-white disabled:opacity-40"
                    >
                      {t("options.send")}
                    </button>
                  </div>
                )}

                <motion.button
                  variants={row}
                  type="button"
                  aria-expanded={aboutOpen}
                  onClick={() => setAboutOpen((value) => !value)}
                  className={rowClass}
                >
                  <Info className={iconClass} strokeWidth={1.9} />
                  <span className="flex-1">{t("options.about")}</span>
                  <ChevronRight
                    className={`size-4 shrink-0 text-ink/70 transition-transform ${aboutOpen ? "rotate-90" : ""}`}
                    strokeWidth={2.4}
                  />
                </motion.button>

                {aboutOpen && (
                  <p className="px-5 pb-3 text-[11.5px] leading-snug text-ink/60">
                    {t("options.why", { car: signature })}
                    {car.location ? ` · ${car.location}` : ""}
                  </p>
                )}

                </>
              )}

              <motion.button variants={row} type="button" onClick={() => void share()} className={rowClass}>
                <Share2 className={iconClass} strokeWidth={1.9} />
                <span className="flex-1">{shared ? t("options.copied") : t("options.share")}</span>
                {shared && <Check className="size-4 text-green-600" strokeWidth={2.6} />}
              </motion.button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
