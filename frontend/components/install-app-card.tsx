"use client";

import { usePathname } from "next/navigation";
import { Check, Download } from "lucide-react";
import { InstallSteps, useInstallApp } from "@/components/install-app-button";

/**
 * The permanent "Install app" card. It sits after the footer, so a visitor who
 * scrolled to the end of any page can still install the app — even when the
 * automatic install sheet was closed earlier. After a successful install the
 * card says thank you instead of vanishing.
 */
export function InstallAppCard() {
  const pathname = usePathname() ?? "/";
  // Administrators install their own app (/admin/kigalicartrader).
  const adminArea = pathname.startsWith("/admin");
  const { installed, justInstalled, promptEvent, ios, busy, showSteps, install } = useInstallApp();

  if (adminArea) return null;
  // Already running as the installed app, and not installed a moment ago.
  if (installed && !justInstalled) return null;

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
              <h2 className="text-[15px] font-extrabold tracking-[-0.01em] text-ink">
                {justInstalled ? "Installed — thank you" : "Install the app"}
              </h2>
              <p className="mt-0.5 text-[12.5px] leading-snug text-ink-3/80">
                {justInstalled
                  ? "Open it from your home screen. It works offline too."
                  : "Opens faster than the browser and works when the signal drops. No app store needed."}
              </p>
            </div>
          </div>

          {justInstalled ? (
            <span className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-emerald-600/25 bg-emerald-500/15 px-5 text-[13px] font-bold text-emerald-800">
              <Check className="size-4" strokeWidth={2.8} />
              Done
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void install()}
              disabled={busy}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-ink px-5 text-[13px] font-bold text-white shadow-[0_10px_24px_-14px_rgba(0,0,0,0.9)] transition active:scale-[0.98] disabled:opacity-60"
            >
              <Download className="size-4" strokeWidth={2.4} />
              {busy ? "Opening…" : promptEvent ? "Install app" : "How to install"}
            </button>
          )}
        </div>

        {showSteps && !promptEvent && !justInstalled && <InstallSteps ios={ios} />}
      </div>
    </div>
  );
}
