"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  CarFront,
  Check,
  Flame,
  Fuel,
  Leaf,
  Minus,
  MoreHorizontal,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
  Zap,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import {
  FUEL_CHOICES,
  hasAnsweredTaste,
  loadTaste,
  saveTaste,
  setTasteSheetOpen,
  skipTaste,
  TASTE_LANDING,
  TASTE_OPEN_EVENT,
  type TasteCondition,
  type TasteOrder,
} from "@/lib/taste";

const FUEL_ICONS: Record<string, typeof Zap> = {
  Electric: Zap,
  Hybrid: Leaf,
  Diesel: Fuel,
  Petrol: Flame,
};

// Two rings of sparkles that fly out of the centre like a small firework. Fixed
// values (no randomness) so the server and the first client render agree.
const SPARKS = Array.from({ length: 18 }, (_, index) => {
  const angle = (index / 18) * Math.PI * 2;
  const radius = index % 2 === 0 ? 142 : 100;
  return {
    x: Math.round(Math.cos(angle) * radius),
    // Slightly flatter than a circle, so the burst frames the text instead of
    // flying across it.
    y: Math.round(Math.sin(angle) * radius * 0.86),
    delay: (index % 6) * 0.1,
    color: index % 3 === 0 ? "text-ink/30" : index % 3 === 1 ? "text-ink/60" : "text-ink/85",
    size: index % 2 === 0 ? "size-[22px]" : "size-[15px]",
  };
});

const TOTAL_STEPS = 3;

/**
 * The first-visit wizard ("What cars are you like?").
 *
 * It opens by itself once on a new device, saves the answers in localStorage
 * and opens the listing already filtered and ordered by them. The same sheet
 * reopens from the feed's "Picked for you" chip when the buyer wants to change
 * their mind.
 */
export function TasteOnboarding() {
  const { t } = useI18n();
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [condition, setCondition] = useState<TasteCondition | null>(null);
  const [fuels, setFuels] = useState<string[]>([]);
  const [order, setOrder] = useState<TasteOrder | null>(null);
  // A saved profile reopened for editing: closing must not count as skipping.
  const editing = useRef(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const start = () => {
      const saved = loadTaste();
      editing.current = Boolean(saved);
      setCondition(saved?.condition ?? null);
      setFuels(saved?.fuels ?? []);
      setOrder(saved?.order ?? null);
      setStep(0);
      setOpen(true);
    };

    window.addEventListener(TASTE_OPEN_EVENT, start);
    let auto: number | undefined;
    if (!hasAnsweredTaste()) auto = window.setTimeout(start, 900);
    return () => {
      window.removeEventListener(TASTE_OPEN_EVENT, start);
      if (auto) window.clearTimeout(auto);
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  // Tells the install offer not to open on top of this sheet.
  useEffect(() => {
    setTasteSheetOpen(open);
  }, [open]);

  function close() {
    if (!editing.current) skipTaste();
    setOpen(false);
  }

  function finish() {
    if (!condition || !order) return;
    saveTaste({ condition, fuels, order });
    setStep(3);
    timer.current = window.setTimeout(() => {
      setOpen(false);
      // The whole catalogue, recommended rather than filtered: the answers only
      // decide who leads the list. A full reload (rather than a client-side
      // navigation) rebuilds the recommendation from the answers that were just
      // saved, and works even on the first visit or when the current page is
      // already the recommended list, where router.push would do nothing.
      const target = new URL(TASTE_LANDING, window.location.origin).href;
      if (window.location.href === target) window.location.reload();
      else window.location.assign(target);
    }, 2100);
  }

  const canNext = step === 0 ? Boolean(condition) : step === 1 ? true : Boolean(order);

  const next = () => {
    if (step < 2) setStep(step + 1);
    else finish();
  };

    // The header states the current question, so it reads "What type of fuel
  // are you like?" on the fuel step instead of the first step's question.
  const stepTitle =
    step === 0
      ? t("taste.title")
      : step === 1
        ? t("taste.fuelTitle")
        : step === 2
          ? t("taste.priceTitle")
          : t("taste.preparing");

  // The background lives in these two states only: a `bg-white` on the shared
  // class would fight the selected `bg-green-*` and leave white text on a white
  // card, which is why a chosen card used to look empty.
  const option = "flex w-full items-center gap-3.5 rounded-2xl border px-4 py-3.5 text-left transition active:scale-[0.99]";
  const optionIdle = "border-ink/10 bg-white text-ink hover:border-ink/30";
  const optionOn = "border-green-600 bg-green-50 text-green-900 shadow-[0_10px_26px_rgba(22,163,74,0.20)] ring-1 ring-green-600";
  const iconOn = "bg-green-600 text-white";
  const iconIdle = "bg-ink/5 text-ink";
  const hintOn = "text-green-800/75";
  const hintIdle = "text-ink/55";

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 backdrop-blur-sm md:items-center md:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="taste-title"
          onClick={close}
        >
          <motion.div
            onClick={(event) => event.stopPropagation()}
            initial={reduceMotion ? false : { y: "100%", opacity: 0.6 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { y: "100%", opacity: 0.6 }}
            transition={{ type: "spring", stiffness: 330, damping: 32, mass: 0.85 }}
            className="w-full max-w-[470px] overflow-hidden rounded-t-[26px] border border-white/60 bg-[#f6f6f6] text-ink shadow-[0_-14px_48px_rgba(0,0,0,0.45)] md:rounded-[26px]"
          >
            <div className="flex items-center justify-between px-5 pb-3 pt-5">
              <h2 id="taste-title" className="flex items-center gap-2 text-[19px] font-extrabold tracking-[-0.02em]">
                <MoreHorizontal className="size-5 shrink-0 text-ink/50" strokeWidth={2.2} />
                <span className="min-w-0">{stepTitle}</span>
              </h2>
              <button
                type="button"
                aria-label={t("car.close")}
                onClick={close}
                className="grid size-9 place-items-center rounded-full text-ink transition hover:bg-ink/10"
              >
                <X className="size-5" strokeWidth={2.2} />
              </button>
            </div>
            <div className="h-px bg-ink/15" />

            {step < 3 && (
              <div className="flex gap-1.5 px-5 pt-3.5" aria-label={t("taste.step", { n: step + 1, total: TOTAL_STEPS })}>
                {Array.from({ length: TOTAL_STEPS }).map((_, index) => (
                  <span
                    key={index}
                    className={`h-1 flex-1 rounded-full transition-colors duration-300 ${
                      index <= step ? "bg-ink" : "bg-ink/15"
                    }`}
                  />
                ))}
              </div>
            )}

            <div className="max-h-[72dvh] overflow-y-auto overscroll-contain px-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={step}
                  initial={reduceMotion ? false : { opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={reduceMotion ? undefined : { opacity: 0, x: -24 }}
                  transition={{ duration: 0.22, ease: "easeOut" }}
                  className="min-h-[286px] py-4"
                >
                  {step === 0 && (
                    <div>
                      <p className="text-[11.5px] leading-snug text-ink/55">{t("taste.conditionBody")}</p>
                      <div className="mt-3.5 grid gap-2.5">
                        {(
                          [
                            { value: "new" as const, icon: Sparkles, title: t("taste.new"), hint: t("taste.newHint") },
                            { value: "used" as const, icon: CarFront, title: t("taste.used"), hint: t("taste.usedHint") },
                          ] satisfies { value: TasteCondition; icon: typeof Sparkles; title: string; hint: string }[]
                        ).map((row) => {
                          const Icon = row.icon;
                          const active = condition === row.value;
                          return (
                            <button
                              key={row.value}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setCondition(row.value)}
                              className={`${option} ${active ? optionOn : optionIdle}`}
                            >
                              <span
                                className={`grid size-10 shrink-0 place-items-center rounded-full ${
                                  active ? iconOn : iconIdle
                                }`}
                              >
                                <Icon className="size-5" strokeWidth={1.9} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-[13px] font-bold">{row.title}</span>
                                <span className={`mt-0.5 block text-[11px] ${active ? hintOn : hintIdle}`}>
                                  {row.hint}
                                </span>
                              </span>
                              {active && <Check className="size-4 shrink-0 text-green-600" strokeWidth={2.8} />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {step === 1 && (
                    <div>
                      <p className="text-[11.5px] leading-snug text-ink/55">{t("taste.fuelBody")}</p>
                      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                        {FUEL_CHOICES.map((fuel) => {
                          const Icon = FUEL_ICONS[fuel] ?? Fuel;
                          const active = fuels.includes(fuel);
                          return (
                            <button
                              key={fuel}
                              type="button"
                              aria-pressed={active}
                              onClick={() =>
                                setFuels((current) =>
                                  current.includes(fuel) ? current.filter((row) => row !== fuel) : [...current, fuel],
                                )
                              }
                              className={`flex flex-col items-start gap-2 rounded-2xl border p-3 text-left transition active:scale-[0.98] ${
                                active ? optionOn : optionIdle
                              }`}
                            >
                              <span className="flex w-full items-center justify-between">
                                <Icon className={`size-5 ${active ? "text-green-700" : ""}`} strokeWidth={2} />
                                {active && <Check className="size-4 text-green-600" strokeWidth={2.8} />}
                              </span>
                              <span className="text-[12.5px] font-bold">{fuel}</span>
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        aria-pressed={fuels.length === 0}
                        onClick={() => setFuels([])}
                        className={`mt-2.5 flex h-11 w-full items-center gap-2.5 rounded-full border px-4 text-left text-[12px] font-bold transition ${
                          fuels.length === 0
                            ? "border-green-600 bg-green-50 text-green-900 ring-1 ring-green-600"
                            : "border-ink/15 bg-white text-ink/75"
                        }`}
                      >
                        <Minus className="size-4 shrink-0" strokeWidth={2.4} />
                        <span className="flex-1">
                          {t("taste.anyFuel")}
                          <span className={`ml-1.5 text-[10.5px] font-medium ${fuels.length === 0 ? "text-green-800/70" : "text-ink/45"}`}>
                            {t("taste.anyFuelHint")}
                          </span>
                        </span>
                        {fuels.length === 0 && <Check className="size-4 shrink-0 text-green-600" strokeWidth={2.8} />}
                      </button>
                    </div>
                  )}

                  {step === 2 && (
                    <div>
                      <p className="text-[11.5px] leading-snug text-ink/55">{t("taste.priceBody")}</p>
                      <div className="mt-3.5 grid gap-2.5">
                        {(
                          [
                            { value: "price_asc" as const, icon: TrendingDown, title: t("taste.lowToHigh"), hint: t("taste.lowToHighHint") },
                            { value: "price_desc" as const, icon: TrendingUp, title: t("taste.highToLow"), hint: t("taste.highToLowHint") },
                            { value: "any" as const, icon: Minus, title: t("taste.anyPrice"), hint: t("taste.anyPriceHint") },
                          ] satisfies { value: TasteOrder; icon: typeof Sparkles; title: string; hint: string }[]
                        ).map((row) => {
                          const Icon = row.icon;
                          const active = order === row.value;
                          return (
                            <button
                              key={row.value}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setOrder(row.value)}
                              className={`${option} ${active ? optionOn : optionIdle}`}
                            >
                              <span
                                className={`grid size-10 shrink-0 place-items-center rounded-full ${
                                  active ? iconOn : iconIdle
                                }`}
                              >
                                <Icon className="size-5" strokeWidth={2.1} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-[13px] font-bold">{row.title}</span>
                                <span className={`mt-0.5 block text-[11px] ${active ? hintOn : hintIdle}`}>
                                  {row.hint}
                                </span>
                              </span>
                              {active && <Check className="size-4 shrink-0 text-green-600" strokeWidth={2.8} />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {step === 3 && (
                    <div className="relative flex min-h-[300px] flex-col items-center justify-center overflow-hidden text-center">
                      {/* An expanding ring, then the sparkles flying out from the
                          centre like a small firework. */}
                      <motion.span
                        aria-hidden
                        className="pointer-events-none absolute size-24 rounded-full border-2 border-ink/25"
                        initial={{ scale: 0.5, opacity: 0.5 }}
                        animate={reduceMotion ? { opacity: 0.25 } : { scale: [0.5, 2.1], opacity: [0.5, 0] }}
                        transition={{ duration: 1.6, repeat: Infinity, ease: "easeOut" }}
                      />
                      <span aria-hidden className="pointer-events-none absolute inset-0 z-0 grid place-items-center">
                        {SPARKS.map((spark, index) => (
                          <motion.span
                            key={index}
                            className="absolute"
                            initial={
                              reduceMotion
                                ? { opacity: 0.7, x: spark.x * 0.35, y: spark.y * 0.35 }
                                : { opacity: 0, x: 0, y: 0, scale: 0.2, rotate: -30 }
                            }
                            animate={
                              reduceMotion
                                ? { opacity: [0.3, 0.8, 0.3] }
                                : {
                                    opacity: [0, 1, 0],
                                                        x: spark.x,
                                    y: spark.y,
                                    scale: [0.2, 1, 0.45],
                                    rotate: [0, 40],
                                  }
                            }
                            transition={{
                              duration: 1.6,
                              delay: spark.delay,
                              repeat: Infinity,
                              repeatDelay: 0.35,
                              ease: "easeOut",
                            }}
                          >
                            <Sparkles className={`${spark.size} ${spark.color}`} strokeWidth={2} />
                          </motion.span>
                        ))}
                      </span>

                      <span className="relative grid size-28 place-items-center">
                        <motion.span
                          aria-hidden
                          className="absolute inset-0 rounded-full bg-ink/5"
                          animate={reduceMotion ? undefined : { scale: [1, 1.18, 1], opacity: [0.7, 0.3, 0.7] }}
                          transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut" }}
                        />
                        <span className="absolute inset-0 rounded-full border-[6px] border-ink/10" />
                        <motion.span
                          className="absolute inset-0 rounded-full border-[6px] border-transparent border-t-ink border-r-ink/40"
                          animate={reduceMotion ? undefined : { rotate: 360 }}
                          transition={{ repeat: Infinity, duration: 1.05, ease: "linear" }}
                        />
                        <motion.span
                          className="relative text-ink"
                          animate={
                            reduceMotion ? undefined : { scale: [1, 1.16, 1], rotate: [0, -10, 10, 0], opacity: [0.85, 1, 0.85] }
                          }
                          transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
                        >
                          <Sparkles className="size-10" strokeWidth={1.9} />
                        </motion.span>
                      </span>

                      <motion.p
                        initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.25, duration: 0.4 }}
                        className="relative z-10 mt-7 text-[24px] font-extrabold tracking-[-0.03em]"
                      >
                        {t("taste.welcome")}
                      </motion.p>
                      <motion.p
                        initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.4, duration: 0.4 }}
                        className="relative z-10 mt-1.5 max-w-[260px] text-[11.5px] leading-snug text-ink/55"
                      >
                        {t("taste.preparingBody")}
                      </motion.p>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>

              {step < 3 && (
                <div className="flex items-center gap-2 border-t border-ink/10 pt-3">
                  {step > 0 && (
                    <button
                      type="button"
                      onClick={() => setStep(step - 1)}
                      aria-label={t("taste.back")}
                      className="grid size-12 shrink-0 place-items-center rounded-full border border-ink/15 bg-white text-ink"
                    >
                      <ArrowLeft className="size-4" strokeWidth={2.4} />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canNext}
                    onClick={next}
                    className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full bg-ink text-[13px] font-extrabold text-white transition active:scale-[0.99] disabled:opacity-40"
                  >
                    {step === 2 ? t("taste.finish") : t("taste.next")}
                    <ArrowRight className="size-4" strokeWidth={2.4} />
                  </button>
                </div>
              )}

              {step < 3 && step === 0 && !editing.current && (
                <button
                  type="button"
                  onClick={close}
                  className="mx-auto mt-2 block text-[11px] font-semibold text-ink/45 underline-offset-2 hover:underline"
                >
                  {t("taste.skip")}
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
