"use client";

export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

// The browser fires `beforeinstallprompt` once per page load and the event can
// be used once. Both the install sheet and the footer install card need it, so
// it is kept here in one place instead of being grabbed twice.
let deferred: InstallPromptEvent | null = null;
let watching = false;
const listeners = new Set<(event: InstallPromptEvent | null) => void>();

function emit() {
  listeners.forEach((listener) => listener(deferred));
}

/** Starts listening for the install event. Safe to call many times. */
export function startInstallWatch() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    emit();
  });
}

/** The browser prompt, when the browser has offered one. */
export function getInstallPrompt() {
  return deferred;
}

export function subscribeInstallPrompt(listener: (event: InstallPromptEvent | null) => void) {
  listeners.add(listener);
  listener(deferred);
  return () => {
    listeners.delete(listener);
  };
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const iphoneLike =
    /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return iphoneLike;
}
