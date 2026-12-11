"use client";

import { useEffect } from "react";

/**
 * A deploy replaces every hashed build file. A page that was built before the
 * deploy — kept by the browser, restored from the back-forward cache, or
 * answered from the service worker's copy — then asks for a file that no
 * longer exists. The router throws, and because the root layout has no other
 * boundary the whole site turns into "Application error: a client-side
 * exception has occurred".
 *
 * One full reload fetches the current page with its current files, so the
 * visitor gets the site back without touching anything. The marker stops a
 * reload loop when the network itself is the problem: one reload per 30
 * seconds, then the error page is shown instead.
 */
const KEY = "kct:chunk-reload-at";
const WINDOW_MS = 30_000;

function isMissingFile(message: string): boolean {
  return (
    /Loading chunk [\w.-]+ failed/i.test(message) ||
    /ChunkLoadError/i.test(message) ||
    /Failed to fetch dynamically imported module/i.test(message) ||
    /error loading dynamically imported module/i.test(message) ||
    /Importing a module script failed/i.test(message)
  );
}

function reloadOnce(): void {
  try {
    const last = Number(window.sessionStorage.getItem(KEY) || 0);
    if (Number.isFinite(last) && Date.now() - last < WINDOW_MS) return;
    window.sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // Private mode: the page is already broken, so reload anyway.
  }
  window.location.reload();
}

export function ChunkRecovery() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      const error = event.error as { name?: string; message?: string } | null;
      const message = `${event.message || ""} ${error?.name || ""} ${error?.message || ""}`;
      if (isMissingFile(message)) reloadOnce();
    };

    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason as { name?: string; message?: string } | string | null;
      const message =
        typeof reason === "string" ? reason : `${reason?.name || ""} ${reason?.message || ""}`;
      if (isMissingFile(message)) reloadOnce();
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
