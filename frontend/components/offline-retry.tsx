"use client";

import { useEffect, useState } from "react";

/**
 * "Try again" on the offline page.
 *
 * The page itself is served from the cache, so a plain link would only land on
 * the same cached copy. This asks the network again, tells the visitor when the
 * phone is still offline instead of looking like a dead button, and reloads by
 * itself the moment the connection comes back.
 */
export function OfflineRetry() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    setOnline(navigator.onLine);
    const back = () => {
      setOnline(true);
      window.location.reload();
    };
    const gone = () => setOnline(false);
    window.addEventListener("online", back);
    window.addEventListener("offline", gone);
    return () => {
      window.removeEventListener("online", back);
      window.removeEventListener("offline", gone);
    };
  }, []);

  return (
    <div className="mt-6 flex flex-col items-center gap-2">
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex h-11 items-center rounded-full bg-white px-6 text-[13px] font-bold text-ink transition active:scale-[0.98]"
      >
        {online ? "Try again" : "Still offline — try again"}
      </button>
      <p className="text-[10.5px] font-medium text-white/45">
        {online ? "The page reloads on its own when the signal returns." : "Waiting for a connection…"}
      </p>
    </div>
  );
}
