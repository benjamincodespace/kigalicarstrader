"use client";

import { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";

/**
 * A small bar that says a new version is ready. The service worker installs and
 * activates a new copy on its own, but the page that is already open keeps the
 * old code until it reloads — an installed app can stay open for days, so the
 * fix would never arrive without this.
 */
export function UpdatePrompt() {
  const { t } = useI18n();
  const [ready, setReady] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    // The very first worker also takes control of the page. Only a worker that
    // replaced one this page already had means a newer version is running.
    const hadController = Boolean(navigator.serviceWorker.controller);

    // The new worker calls skipWaiting, so it takes over at once and this fires.
    const onControllerChange = () => {
      if (hadController) setReady(true);
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    // A worker that is already waiting (a build that does not skip waiting)
    // means the same thing: the page is older than the installed copy.
    navigator.serviceWorker.ready
      .then((registration) => {
        if (hadController && registration.waiting) setReady(true);
      })
      .catch(() => undefined);

    return () => navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
  }, []);

  function reload() {
    navigator.serviceWorker
      .getRegistration()
      .then((registration) => registration?.waiting?.postMessage("SKIP_WAITING"))
      .catch(() => undefined);
    window.location.reload();
  }

  if (!ready || hidden) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-3 top-3 z-[85] mx-auto flex max-w-[430px] items-center gap-2 rounded-full border border-white/70 bg-white/85 px-3.5 py-2 text-ink shadow-[0_10px_30px_rgba(0,0,0,0.2)] backdrop-blur-2xl backdrop-saturate-150 md:top-14"
    >
      <RefreshCw className="size-4 shrink-0" strokeWidth={2.4} />
      <p className="min-w-0 flex-1 text-[11.5px] font-semibold">{t("update.title")}</p>
      <button
        type="button"
        onClick={reload}
        className="h-8 shrink-0 rounded-full bg-ink px-3 text-[11px] font-bold text-white transition active:scale-[0.97]"
      >
        {t("update.reload")}
      </button>
      <button
        type="button"
        aria-label={t("update.later")}
        onClick={() => setHidden(true)}
        className="grid size-7 shrink-0 place-items-center rounded-full text-ink/50 transition hover:bg-ink/5"
      >
        <X className="size-3.5" strokeWidth={2.6} />
      </button>
    </div>
  );
}
