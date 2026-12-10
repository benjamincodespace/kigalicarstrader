"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Download, MoreVertical, Plus, Share, Smartphone } from "lucide-react";
import {
  getInstallPrompt,
  isIos,
  isStandalone,
  startInstallWatch,
  subscribeInstallPrompt,
  type InstallPromptEvent,
} from "@/lib/pwa";

/**
 * The permanent "Install app" card. It sits after the footer, so a visitor who
 * scrolled to the end of any page can still install the app — even when the
 * automatic install sheet was closed earlier. Where the browser offers its own
 * prompt it is used directly; otherwise the card shows the manual steps.
 */
export function InstallAppCard() {
  const pathname = usePathname() ?? "/";
  // Administrators install their own app (/admin/kigalicartrader).
  const adminArea = pathname.startsWith("/admin");
  const [installed, setInstalled] = useState(true);
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    setInstalled(isStandalone());
    setIos(isIos());
    startInstallWatch();
    setPromptEvent(getInstallPrompt());
    const unsubscribe = subscribeInstallPrompt(setPromptEvent);
    const onInstalled = () => setInstalled(true);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      unsubscribe();
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [pathname]);

  async function install() {
    if (!promptEvent) {
      setShowSteps((open) => !open);
      return;
    }
    setBusy(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
    } catch {
      /* the browser withdrew the prompt; show the manual steps instead */
      setShowSteps(true);
    }
    setBusy(false);
  }

  if (installed || adminArea) return null;

  return (
    <div className="mx-auto w-full max-w-[1100px] px-5 pb-[calc(5.75rem+env(safe-area-inset-bottom))] pt-8 md:px-8 md:pb-10">
      <div
        id="install-app"
        className="relative overflow-hidden rounded-[26px] border border-white/70 bg-white/55 p-5 shadow-[0_10px_30px_-22px_rgba(15,23,42,0.5)] ring-1 ring-inset ring-white/30 backdrop-blur-2xl backdrop-saturate-150"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/60 bg-ink shadow-[0_8px_20px_-12px_rgba(0,0,0,0.6)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icons/icon-192.png" alt="" width={48} height={48} className="size-full object-cover" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[15px] font-extrabold tracking-[-0.01em] text-ink">Install the app</h2>
              <p className="mt-0.5 text-[12.5px] leading-snug text-ink-3/80">
                Opens faster than the browser and works when the signal drops. No app store needed.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void install()}
            disabled={busy}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-ink px-5 text-[13px] font-bold text-white shadow-[0_10px_24px_-14px_rgba(0,0,0,0.9)] transition active:scale-[0.98] disabled:opacity-60"
          >
            <Download className="size-4" strokeWidth={2.4} />
            {busy ? "Opening…" : promptEvent ? "Install app" : "How to install"}
          </button>
        </div>

        {showSteps && !promptEvent && (
          <ol className="mt-4 space-y-2.5 rounded-[20px] border border-white/60 bg-white/50 p-3.5 text-[12px] leading-snug text-ink-3/90">
            {ios ? (
              <>
                <li className="flex items-center gap-2.5">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/80">
                    <Share className="size-3.5" strokeWidth={2.2} />
                  </span>
                  <span>
                    Tap <strong className="font-bold text-ink">Share</strong> in Safari
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/80">
                    <Plus className="size-3.5" strokeWidth={2.4} />
                  </span>
                  <span>
                    Choose <strong className="font-bold text-ink">Add to Home Screen</strong>
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/80">
                    <Smartphone className="size-3.5" strokeWidth={2.2} />
                  </span>
                  <span>
                    Tap <strong className="font-bold text-ink">Add</strong> — the app opens full screen
                  </span>
                </li>
              </>
            ) : (
              <>
                <li className="flex items-center gap-2.5">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/80">
                    <MoreVertical className="size-3.5" strokeWidth={2.3} />
                  </span>
                  <span>Open the browser menu</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/80">
                    <Plus className="size-3.5" strokeWidth={2.4} />
                  </span>
                  <span>
                    Choose <strong className="font-bold text-ink">Install app</strong> or{" "}
                    <strong className="font-bold text-ink">Add to Home screen</strong>
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/80">
                    <Download className="size-3.5" strokeWidth={2.2} />
                  </span>
                  <span>
                    Tap <strong className="font-bold text-ink">Install</strong>
                  </span>
                </li>
              </>
            )}
          </ol>
        )}
      </div>
    </div>
  );
}
