"use client";

import { useEffect } from "react";

/**
 * The last line of defence: an error thrown by the root layout itself. Next
 * would otherwise print "Application error: a client-side exception has
 * occurred" and nothing else, which tells the visitor nothing and offers no
 * way out.
 *
 * A missing build file is the usual cause — the page was built before the last
 * deploy — so one reload is offered at once. The page is plain on purpose: it
 * has no providers and no stylesheet, because those are exactly what may have
 * failed.
 */
export default function GlobalError({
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
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: "24px",
          background: "#111214",
          color: "#ffffff",
          fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
          textAlign: "center",
        }}
      >
        <div style={{ maxWidth: 340 }}>
          <p style={{ fontSize: 26, fontWeight: 800, margin: 0 }}>Something went wrong</p>
          <p style={{ fontSize: 13, lineHeight: 1.4, color: "rgba(255,255,255,0.65)", marginTop: 8 }}>
            The page could not load. Reload to get the newest version of the site.
          </p>
          <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 20 }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                height: 42,
                padding: "0 20px",
                borderRadius: 999,
                border: "none",
                background: "#ffffff",
                color: "#111214",
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              Reload
            </button>
            <button
              type="button"
              onClick={reset}
              style={{
                height: 42,
                padding: "0 20px",
                borderRadius: 999,
                border: "1px solid rgba(255,255,255,0.25)",
                background: "transparent",
                color: "#ffffff",
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              Try again
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
