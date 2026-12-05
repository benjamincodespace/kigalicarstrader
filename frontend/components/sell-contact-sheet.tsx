"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, MessageCircle, Phone, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { displayPhone, useSiteSettings } from "@/lib/site-settings";

/**
 * Buyers cannot publish a listing themselves, so "Sell your car" opens the two
 * ways to reach the team: a WhatsApp chat or a phone call.
 */
export function SellContactSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { telHref, whatsapp, primary } = useSiteSettings();

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 backdrop-blur-sm md:items-center md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={t("sell.title")}
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 48, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 48, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[430px] rounded-t-[26px] border border-white/15 bg-[#131313]/92 p-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] text-white shadow-[0_-12px_48px_rgba(0,0,0,0.55)] backdrop-blur-2xl md:rounded-[26px] md:pb-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[9.5px] font-semibold uppercase tracking-[0.18em] text-white/45">
                  {t("sell.eyebrow")}
                </p>
                <h3 className="mt-1 text-[17px] font-extrabold leading-tight">{t("sell.title")}</h3>
              </div>
              <button
                type="button"
                aria-label={t("car.close")}
                onClick={onClose}
                className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10"
              >
                <X className="size-4" />
              </button>
            </div>

            <p className="mt-2 text-[11.5px] leading-snug text-white/60">{t("sell.body")}</p>

            <div className="mt-4 space-y-2">
              <a
                href={whatsapp(t("sell.whatsappMessage"))}
                target="_blank"
                rel="noreferrer"
                onClick={onClose}
                className="flex h-12 items-center gap-3 rounded-2xl bg-[#25D366] px-4 text-[12.5px] font-extrabold text-[#08331b]"
              >
                <MessageCircle className="size-5 shrink-0" strokeWidth={2.2} />
                <span className="min-w-0 flex-1 truncate">{t("sell.whatsapp")}</span>
                <ArrowUpRight className="size-4 shrink-0" />
              </a>
              <a
                href={telHref}
                onClick={onClose}
                className="flex h-12 items-center gap-3 rounded-2xl border border-white/20 bg-white/5 px-4 text-[12.5px] font-extrabold text-white"
              >
                <Phone className="size-5 shrink-0" strokeWidth={2.2} />
                <span className="min-w-0 flex-1 truncate">{t("sell.call", { phone: displayPhone(primary.phone) })}</span>
                <ArrowUpRight className="size-4 shrink-0 text-white/50" />
              </a>
            </div>

            <p className="mt-3 text-center text-[10px] text-white/40">{t("sell.note")}</p>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
