"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";

// Brand names are proper nouns, so they read the same in every language.
const BRANDS = ["Toyota", "Kia", "Hyundai", "Nissan", "BMW", "Mercedes"];

const list = {
  hidden: {},
  show: { transition: { staggerChildren: 0.045, delayChildren: 0.12 } },
};
const chip = {
  hidden: { opacity: 0, y: 8, scale: 0.92 },
  show: { opacity: 1, y: 0, scale: 1, transition: { type: "spring" as const, stiffness: 420, damping: 24 } },
};

type Props = {
  open: boolean;
  initialQuery?: string;
  onOpen: () => void;
  onClose: () => void;
  onSubmit: (query: string) => void;
};

/**
 * The header search icon used to only focus an input that is already on screen,
 * so on desktop it looked like nothing happened. This opens a real search panel
 * instead: it drops in with a spring, blurs the page behind it and puts the
 * cursor straight in the field.
 */
export function SearchOverlay({ open, initialQuery = "", onOpen, onClose, onSubmit }: Props) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [value, setValue] = useState(initialQuery);

  // "/" opens the panel from anywhere on desktop, the way a search field is
  // normally summoned, but never while the user is already typing somewhere.
  useEffect(() => {
    if (open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) return;
      event.preventDefault();
      onOpen();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onOpen]);

  useEffect(() => {
    if (!open) return;
    setValue(initialQuery);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focus = window.setTimeout(() => inputRef.current?.focus(), 140);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(focus);
    };
  }, [open, initialQuery, onClose]);

  function submit(query: string) {
    onSubmit(query.trim());
    onClose();
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[80] flex items-start justify-center px-3 pt-[max(4.5rem,9vh)] md:pt-[15vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <motion.button
            type="button"
            aria-label={t("car.close")}
            onClick={onClose}
            className="absolute inset-0 cursor-default bg-ink/55 backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={t("cars.searchAria")}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -56, scale: 0.92 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -28, scale: 0.96 }}
            transition={reduce ? { duration: 0.15 } : { type: "spring", stiffness: 300, damping: 24, mass: 0.85 }}
            className="relative w-full max-w-xl"
          >
            {/* Halo that blooms behind the panel as it lands. */}
            <motion.span
              aria-hidden
              className="pointer-events-none absolute -inset-1 rounded-[30px] bg-[radial-gradient(60%_120%_at_50%_0%,rgba(47,124,246,0.55),rgba(47,124,246,0)_70%)] blur-xl"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ delay: 0.05, duration: 0.4 }}
            />

            <div className="relative overflow-hidden rounded-[26px] bg-white text-ink shadow-[0_40px_90px_-24px_rgba(0,0,0,0.6)]">
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  submit(value);
                }}
                className="flex items-center gap-2 p-2.5 pl-4 md:p-3 md:pl-5"
              >
                <motion.span
                  aria-hidden
                  initial={reduce ? false : { rotate: -20, scale: 0.6, opacity: 0 }}
                  animate={{ rotate: 0, scale: 1, opacity: 1 }}
                  transition={{ delay: 0.1, type: "spring", stiffness: 380, damping: 18 }}
                >
                  <Search className="size-5 shrink-0 text-ink/70" strokeWidth={2.4} />
                </motion.span>
                <input
                  ref={inputRef}
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  placeholder={t("cars.searchPlaceholder")}
                  maxLength={60}
                  aria-label={t("cars.searchAria")}
                  className="min-w-0 flex-1 bg-transparent py-2.5 text-[14px] outline-none placeholder:text-ink/45 md:text-[15px]"
                />
                {value && (
                  <button
                    type="button"
                    aria-label={t("car.close")}
                    onClick={() => {
                      setValue("");
                      inputRef.current?.focus();
                    }}
                    className="grid size-7 shrink-0 place-items-center rounded-full text-ink/40 transition hover:bg-ink/5 hover:text-ink"
                  >
                    <X className="size-4" strokeWidth={2.4} />
                  </button>
                )}
                <button
                  type="submit"
                  className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-ink px-4 text-[11.5px] font-bold text-white transition active:scale-95 md:px-5"
                >
                  {t("cars.search")}
                  <ArrowRight className="size-3.5" strokeWidth={2.6} />
                </button>
              </form>

              <motion.div
                variants={list}
                initial="hidden"
                animate="show"
                className="border-t border-ink/5 px-4 pb-3.5 pt-2.5 md:px-5"
              >
                <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-ink/40">{t("cars.popular")}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {BRANDS.map((brand) => (
                    <motion.button
                      key={brand}
                      type="button"
                      variants={chip}
                      onClick={() => submit(brand)}
                      className="rounded-full border border-ink/10 bg-[#F4F4F5] px-3 py-1.5 text-[11px] font-semibold transition hover:border-ink hover:bg-ink hover:text-white"
                    >
                      {brand}
                    </motion.button>
                  ))}
                </div>
              </motion.div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
