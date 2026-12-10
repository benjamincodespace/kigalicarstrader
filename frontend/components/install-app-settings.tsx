"use client";

import { Check, Download } from "lucide-react";
import { InstallSteps, useInstallApp } from "@/components/install-app-button";
import { useI18n } from "@/lib/i18n";

/**
 * The same install offer in Settings, so a visitor does not have to scroll to
 * the end of a page to find it. When the app is already installed it shows a
 * short confirmation instead of a button.
 */
export function InstallAppSettings() {
  const { t } = useI18n();
  const { installed, justInstalled, promptEvent, ios, busy, showSteps, install } = useInstallApp();

  return (
    <section className="mt-3 rounded-2xl bg-white p-4 lg:col-start-1 lg:row-start-5 lg:mt-0">
      <div className="flex items-center gap-2">
        <Download className="size-4" />
        <div>
          <h2 className="text-[13px] font-extrabold leading-none">{t("settings.install")}</h2>
          <p className="mt-1 text-[9.5px] text-ink/50">{t("settings.installHint")}</p>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-3 border-t border-ink/5 pt-3">
        <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-xl border border-ink/10 bg-ink">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/icon-192.png" alt="" width={36} height={36} className="size-full object-cover" />
        </span>
        <p className="min-w-0 flex-1 text-[10.5px] leading-snug text-ink/55">
          {installed || justInstalled ? t("settings.installDone") : t("settings.installOffline")}
        </p>
        {installed || justInstalled ? (
          <span className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 text-[11px] font-bold text-emerald-800">
            <Check className="size-3.5" strokeWidth={2.8} />
            {justInstalled ? t("settings.installDone") : null}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => void install()}
            disabled={busy}
            className="h-9 shrink-0 rounded-full bg-ink px-4 text-[11px] font-bold text-white transition active:scale-[0.98] disabled:opacity-60"
          >
            {busy ? t("settings.installOpening") : promptEvent ? t("settings.installButton") : t("settings.installHowTo")}
          </button>
        )}
      </div>

      {showSteps && !promptEvent && !installed && !justInstalled && <InstallSteps ios={ios} />}
    </section>
  );
}
