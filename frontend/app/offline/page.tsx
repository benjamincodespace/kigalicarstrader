import type { Metadata } from "next";
import Link from "next/link";
import { WifiOff } from "lucide-react";

export const metadata: Metadata = {
  title: "You're offline",
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <main className="app-column-dark flex min-h-[100dvh] flex-col items-center justify-center px-6 text-center text-white">
      <span className="grid size-16 place-items-center rounded-[22px] border border-white/20 bg-white/10 shadow-[0_18px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl">
        <WifiOff className="size-7" strokeWidth={1.8} />
      </span>
      <h1 className="mt-5 text-[26px] font-extrabold tracking-[-0.02em]">You&apos;re offline</h1>
      <p className="mt-2 max-w-xs text-[13px] leading-snug text-white/65">
        The connection dropped. Pages you opened before are still available, and prices refresh as soon as you are
        back online.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex h-11 items-center rounded-full bg-white px-6 text-[13px] font-bold text-ink transition active:scale-[0.98]"
      >
        Try again
      </Link>
    </main>
  );
}
