"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Download, Loader2, Share, ShieldCheck, Smartphone } from "lucide-react";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/**
 * The administrator app's entry point. The manifest's start_url is this page, so
 * an installed copy lands here first and goes straight to the dashboard; in a
 * browser it offers the install button instead.
 */
export function AdminInstall() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    // Inside the installed app there is nothing to install: open the panel.
    if (isStandalone()) {
      router.replace("/admin");
      return;
    }
    setChecking(false);
    setIos(isIos());

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [router]);

  async function install() {
    if (!promptEvent) return;
    setBusy(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
    } catch {
      /* the browser withdrew the prompt */
    }
    setPromptEvent(null);
    setBusy(false);
  }

  if (checking) {
    return (
      <main className="app-column flex min-h-screen items-center justify-center bg-ink text-white">
        <Loader2 className="size-5 animate-spin" />
      </main>
    );
  }

  return (
    <main className="app-column flex min-h-screen flex-col bg-[#F4F4F5]">
      <header className="bg-ink px-4 pb-10 pt-6 text-white">
        <div className="mx-auto w-full max-w-[520px]">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[9.5px] font-bold uppercase tracking-[0.14em]">
            <ShieldCheck className="size-3" /> Administrators only
          </span>
          <div className="mt-4 flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/icon-192.png" alt="" width={56} height={56} className="size-14 rounded-2xl" />
            <h1 className="text-[24px] font-extrabold leading-tight tracking-[-0.03em]">
              Kigali Cars
              <br />
              Administrator
            </h1>
          </div>
          <p className="mt-3 max-w-[380px] text-[12.5px] leading-snug text-white/75">
            Install this once and the admin panel opens straight from your home screen — no need to type this address again.
          </p>
        </div>
      </header>

      <div className="mx-auto -mt-6 w-full max-w-[520px] flex-1 px-4 pb-16">
        <div className="rounded-[26px] bg-white p-4 shadow-[0_12px_40px_rgba(0,0,0,0.08)]">
          {ios ? (
            <div className="space-y-3">
              <p className="text-[12px] font-extrabold">Add it from Safari</p>
              <ol className="space-y-2 text-[11.5px] leading-snug text-ink/70">
                <li className="flex gap-2">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-[9px] font-bold text-white">1</span>
                  Tap <Share className="size-3.5" /> Share in the toolbar.
                </li>
                <li className="flex gap-2">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-[9px] font-bold text-white">2</span>
                  Choose <span className="font-bold">Add to Home Screen</span>.
                </li>
                <li className="flex gap-2">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-[9px] font-bold text-white">3</span>
                  Open it from the home screen — it starts in the admin panel.
                </li>
              </ol>
            </div>
          ) : installed ? (
            <div className="flex items-start gap-2 text-[12px] font-semibold">
              <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />
              Installed. Open it from your home screen to go straight to the panel.
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void install()}
                disabled={busy || !promptEvent}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[13px] font-bold text-white disabled:opacity-50"
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" strokeWidth={2.4} />}
                {promptEvent ? "Install admin app" : "Install from your browser menu"}
              </button>
              {!promptEvent && (
                <p className="mt-2 flex items-start gap-1.5 text-[10.5px] leading-snug text-ink/55">
                  <Smartphone className="mt-0.5 size-3.5 shrink-0" />
                  In Chrome use the ⋮ menu → <span className="font-semibold">Install app</span>. In Safari use Share → Add to
                  Home Screen.
                </p>
              )}
            </>
          )}

          <Link
            href="/admin"
            className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-full border border-ink/15 text-[12px] font-bold"
          >
            Open the admin panel now <ArrowRight className="size-3.5" />
          </Link>
        </div>

        <p className="mt-4 text-center text-[10px] leading-snug text-ink/45">
          Keep this address private. Signing in still requires an administrator account.
        </p>
      </div>
    </main>
  );
}
