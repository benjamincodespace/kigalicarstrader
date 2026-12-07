"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Download, Plus, Share, Smartphone, X } from "lucide-react";
import { hasAnsweredTaste, isTasteSheetOpen, TASTE_EVENT } from "@/lib/taste";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_KEY = "kct:install-dismissed";
const DISMISS_DAYS = 5;
const SHOW_DELAY = 3500;

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const iphoneLike = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return iphoneLike;
}

/**
 * Registers the service worker and asks the buyer to install the app with an
 * iOS-style glass sheet. On iPhone/iPad the system install prompt does not
 * exist, so it shows the Share → Add to Home Screen steps instead.
 */
export function PwaInstall() {
  const pathname = usePathname();
  // Administrators install their own app (/admin/kigalicartrader), so the
  // buyer install sheet never appears in the admin area.
  const adminArea = pathname?.startsWith("/admin") ?? false;
  const [open, setOpen] = useState(false);
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      // updateViaCache "none" keeps the browser's HTTP cache out of the check for
      // a new worker, so a fix reaches an installed copy on the next visit
      // instead of whenever the cached sw.js happens to expire.
      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .then((registration) => {
          // Check once per load as well; installed apps can stay open for days.
          void registration.update().catch(() => undefined);
        })
        .catch(() => undefined);
    }

    if (isStandalone() || adminArea) return;
    setIos(isIos());

    try {
      const dismissedAt = Number(window.localStorage.getItem(DISMISS_KEY) || 0);
      if (dismissedAt && Date.now() - dismissedAt < DISMISS_DAYS * 86_400_000) return;
    } catch {
      /* storage blocked: still offer the install sheet */
    }

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      remember();
      setOpen(false);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    // The first-visit "What cars are you like?" sheet comes first. Showing the
    // install offer on top of it stacks two sheets on a brand-new visitor, so
    // this waits until that one is answered (or dismissed).
    let timer = 0;
    const show = () => {
      // Never stack this offer over the "What cars are you like?" sheet; wait
      // until that one is closed instead.
      if (isTasteSheetOpen()) {
        timer = window.setTimeout(show, 2000);
        return;
      }
      setOpen(true);
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(show, SHOW_DELAY);
    };
    if (hasAnsweredTaste()) schedule();
    else window.addEventListener(TASTE_EVENT, schedule, { once: true });

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(TASTE_EVENT, schedule);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [adminArea]);

  function remember() {
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* private mode: the sheet just appears again next visit */
    }
  }

  function dismiss() {
    remember();
    setOpen(false);
  }

  async function install() {
    if (!promptEvent) return;
    setBusy(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        remember();
        setOpen(false);
      }
    } catch {
      /* the browser withdrew the prompt; leave the sheet open */
    }
    setPromptEvent(null);
    setBusy(false);
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[90] flex items-end justify-center bg-black/40 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-[3px] md:items-center md:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={dismiss}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-title"
            onClick={(event) => event.stopPropagation()}
            initial={{ y: 90, opacity: 0, scale: 0.94 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 90, opacity: 0, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 300, damping: 28, mass: 0.9 }}
            className="relative w-full max-w-[420px] overflow-hidden rounded-[34px] border border-white/50 bg-white/25 p-5 text-ink shadow-[0_28px_90px_rgba(0,0,0,0.55)] backdrop-blur-3xl backdrop-saturate-150 md:p-6"
          >
            {/* Glass layers: top-left sheen, specular edge, soft inner glow. */}
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.6)_0%,rgba(255,255,255,0.08)_42%,rgba(255,255,255,0.32)_100%)]"
            />
            <span aria-hidden className="pointer-events-none absolute inset-[1px] rounded-[33px] ring-1 ring-inset ring-white/40" />
            <span aria-hidden className="pointer-events-none absolute -top-20 left-1/2 h-40 w-56 -translate-x-1/2 rounded-full bg-white/40 blur-3xl" />

            <div className="relative">
              <div className="flex items-start gap-3.5">
                <span className="grid size-[64px] shrink-0 place-items-center overflow-hidden rounded-[20px] border border-white/40 bg-ink shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/icons/icon-192.png" alt="" width={64} height={64} className="size-full object-cover" />
                </span>
                <div className="min-w-0 flex-1 pt-0.5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/50">Kigali Car&apos;s Trade</p>
                  <h2 id="pwa-install-title" className="mt-0.5 text-[20px] font-extrabold leading-tight tracking-[-0.02em]">
                    Install the app
                  </h2>
                  <p className="mt-1 text-[11.5px] leading-snug text-ink/65">
                    Faster than the browser, works when the signal drops, and sits on your home screen.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close install prompt"
                  onClick={dismiss}
                  className="grid size-8 shrink-0 place-items-center rounded-full border border-white/40 bg-white/30 text-ink/70 backdrop-blur-md transition active:scale-95"
                >
                  <X className="size-4" strokeWidth={2.6} />
                </button>
              </div>

              <div className="mt-4 rounded-[22px] border border-white/35 bg-white/25 p-3.5 backdrop-blur-md">
                {ios ? (
                  <ol className="space-y-2.5 text-[11.5px] leading-snug text-ink/75">
                    <li className="flex items-center gap-2.5">
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/70">
                        <Share className="size-3.5" strokeWidth={2.2} />
                      </span>
                      <span>
                        Tap <strong className="font-bold text-ink">Share</strong> in Safari
                      </span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/70">
                        <Plus className="size-3.5" strokeWidth={2.4} />
                      </span>
                      <span>
                        Choose <strong className="font-bold text-ink">Add to Home Screen</strong>
                      </span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/70">
                        <Smartphone className="size-3.5" strokeWidth={2.2} />
                      </span>
                      <span>
                        Tap <strong className="font-bold text-ink">Add</strong> — the app opens full screen
                      </span>
                    </li>
                  </ol>
                ) : promptEvent ? (
                  <div className="flex items-center gap-2.5 text-[11.5px] leading-snug text-ink/70">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/70">
                      <Download className="size-4" strokeWidth={2.2} />
                    </span>
                    <span>Add it to your home screen in one tap. No app store, no account needed.</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5 text-[11.5px] leading-snug text-ink/70">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/70">
                      <Download className="size-4" strokeWidth={2.2} />
                    </span>
                    <span>
                      Open your browser menu and choose <strong className="font-bold text-ink">Install app</strong> or{" "}
                      <strong className="font-bold text-ink">Add to Home screen</strong>.
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-3.5 flex gap-2">
                {!ios && promptEvent ? (
                  <button
                    type="button"
                    onClick={() => void install()}
                    disabled={busy}
                    className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-ink text-[13px] font-bold text-white shadow-[0_10px_24px_rgba(0,0,0,0.35)] transition active:scale-[0.98] disabled:opacity-60"
                  >
                    <Download className="size-4" strokeWidth={2.4} />
                    {busy ? "Opening…" : "Install app"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={dismiss}
                    className="h-11 flex-1 rounded-full bg-ink text-[13px] font-bold text-white shadow-[0_10px_24px_rgba(0,0,0,0.35)] transition active:scale-[0.98]"
                  >
                    Got it
                  </button>
                )}
                <button
                  type="button"
                  onClick={dismiss}
                  className="h-11 flex-1 rounded-full border border-white/50 bg-white/25 text-[12.5px] font-bold text-ink/80 backdrop-blur-md transition active:scale-[0.98]"
                >
                  Not now
                </button>
              </div>

              <p className="mt-2.5 text-center text-[9.5px] font-medium text-ink/45">
                Works offline • ~1 MB • No app store
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
