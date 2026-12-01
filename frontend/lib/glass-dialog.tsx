"use client";

import { useEffect, useState } from "react";

type Options = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
};

type Request = Options & { resolve: (ok: boolean) => void };

let enqueue: ((request: Request) => void) | null = null;

/**
 * Glass replacement for window.confirm(), so phones never show the native iOS
 * or Android alert sheet.
 *
 *   if (!(await confirmGlass({ title: "Delete this listing?" }))) return;
 */
export function confirmGlass(options: Options): Promise<boolean> {
  return new Promise((resolve) => {
    if (enqueue) enqueue({ ...options, resolve });
    else resolve(false);
  });
}

/** Mounted once in the root layout; renders whichever prompt is pending. */
export function GlassDialogHost() {
  const [request, setRequest] = useState<Request | null>(null);

  useEffect(() => {
    enqueue = setRequest;
    return () => {
      enqueue = null;
    };
  }, []);

  useEffect(() => {
    if (!request) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        request.resolve(false);
        setRequest(null);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [request]);

  if (!request) return null;

  const close = (ok: boolean) => {
    request.resolve(ok);
    setRequest(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={request.title}
      onClick={() => close(false)}
      className="fixed inset-0 z-[80] grid place-items-center bg-ink/25 p-5 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[340px] overflow-hidden rounded-3xl border border-white/60 bg-white/65 text-ink shadow-[0_24px_60px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-2xl backdrop-saturate-150"
      >
        <div className="px-5 pb-4 pt-5">
          <p className="text-[14px] font-extrabold leading-snug">{request.title}</p>
          {request.message && <p className="mt-1.5 text-[11.5px] leading-snug text-ink/60">{request.message}</p>}
        </div>
        <div className="flex gap-2 border-t border-white/60 p-2.5">
          <button
            type="button"
            onClick={() => close(false)}
            className="h-10 flex-1 rounded-full bg-white/70 text-[12px] font-bold text-ink/70 transition hover:bg-white"
          >
            {request.cancelLabel ?? "Cancel"}
          </button>
          <button
            type="button"
            onClick={() => close(true)}
            autoFocus
            className="h-10 flex-1 rounded-full bg-ink text-[12px] font-bold text-white transition hover:bg-ink-2"
          >
            {request.confirmLabel ?? "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}
