"use client";

import { useEffect, useState } from "react";
import { Download, MoreVertical, Plus, Share, Smartphone } from "lucide-react";
import { api } from "@/lib/api";
import {
  getInstallPrompt,
  isIos,
  isStandalone,
  startInstallWatch,
  subscribeInstallPrompt,
  type InstallPromptEvent,
} from "@/lib/pwa";

/**
 * One install offer, shared by the card at the end of a page and the Settings
 * row. It keeps the browser's install event, counts every tap for the admin and
 * remembers that the app was just installed, so the button can say thank you.
 */
export function useInstallApp() {
  const [installed, setInstalled] = useState(true);
  const [justInstalled, setJustInstalled] = useState(false);
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    setInstalled(isStandalone());
    setIos(isIos());
    startInstallWatch();
    setPromptEvent(getInstallPrompt());
    const unsubscribe = subscribeInstallPrompt(setPromptEvent);
    const onInstalled = () => {
      setInstalled(true);
      setJustInstalled(true);
      setShowSteps(false);
    };
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      unsubscribe();
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    // Counted once per tap, so the admin sees how many people want the app.
    void api.trackInstall(window.location.pathname).catch(() => undefined);
    if (!promptEvent) {
      setShowSteps((open) => !open);
      return;
    }
    setBusy(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        setJustInstalled(true);
        setShowSteps(false);
      }
    } catch {
      /* the browser withdrew the prompt; show the steps instead */
      setShowSteps(true);
    }
    setBusy(false);
  }

  return { installed, justInstalled, promptEvent, ios, busy, showSteps, install };
}

/** The manual install steps, used when the browser offers no prompt. */
export function InstallSteps({ ios }: { ios: boolean }) {
  const row = "flex items-center gap-2.5";
  const chip = "grid size-7 shrink-0 place-items-center rounded-lg bg-white/80";
  const strong = "font-bold text-ink";

  return (
    <ol className="mt-3 space-y-2.5 rounded-[20px] border border-white/60 bg-white/50 p-3.5 text-[12px] leading-snug text-ink-3/90">
      {ios ? (
        <>
          <li className={row}>
            <span className={chip}>
              <Share className="size-3.5" strokeWidth={2.2} />
            </span>
            <span>
              Tap <strong className={strong}>Share</strong> in Safari
            </span>
          </li>
          <li className={row}>
            <span className={chip}>
              <Plus className="size-3.5" strokeWidth={2.4} />
            </span>
            <span>
              Choose <strong className={strong}>Add to Home Screen</strong>
            </span>
          </li>
          <li className={row}>
            <span className={chip}>
              <Smartphone className="size-3.5" strokeWidth={2.2} />
            </span>
            <span>
              Tap <strong className={strong}>Add</strong> — the app opens full screen
            </span>
          </li>
        </>
      ) : (
        <>
          <li className={row}>
            <span className={chip}>
              <MoreVertical className="size-3.5" strokeWidth={2.3} />
            </span>
            <span>Open the browser menu</span>
          </li>
          <li className={row}>
            <span className={chip}>
              <Plus className="size-3.5" strokeWidth={2.4} />
            </span>
            <span>
              Choose <strong className={strong}>Install app</strong> or{" "}
              <strong className={strong}>Add to Home screen</strong>
            </span>
          </li>
          <li className={row}>
            <span className={chip}>
              <Download className="size-3.5" strokeWidth={2.2} />
            </span>
            <span>
              Tap <strong className={strong}>Install</strong>
            </span>
          </li>
        </>
      )}
    </ol>
  );
}
