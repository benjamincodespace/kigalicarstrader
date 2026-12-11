"use client";

import { useEffect } from "react";
import { RefreshCw } from "lucide-react";

/**
 * A page that throws while it renders. The header, the footer and the bottom
 * nav keep working, so the visitor can move on instead of losing the site; a
 * reload is the first choice because a new deploy is the usual cause and the
 * reload is what brings its files in.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[70dvh] w-full max-w-[430px] flex-col items-center justify-center px-6 pb-24 text-center">
      <span className="grid size-14 place-items-center rounded-[20px] border border-ink/10 bg-ink/5">
        <RefreshCw className="size-6 text-ink" strokeWidth={2.2} />
      </span>
      <h1 className="mt-5 text-[22px] font-extrabold tracking-[-0.02em] text-ink">This page did not load</h1>
      <p className="mt-2 max-w-xs text-[13px] leading-snug text-ink/60">
        Reload to get the newest version of the site. If it still fails, your connection may be down.
      </p>
      <div className="mt-5 flex items-center gap-2">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="h-10 rounded-full bg-ink px-5 text-[12.5px] font-bold text-white transition active:scale-[0.97]"
        >
          Reload
        </button>
        <button
          type="button"
          onClick={reset}
          className="h-10 rounded-full border border-ink/15 px-5 text-[12.5px] font-bold text-ink transition active:scale-[0.97]"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
