"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";

// Every Call / WhatsApp tap on the site is stored by the API. The bottom bar
// shows how many taps the admin has not looked at yet, and the Calls page
// clears that number when it is opened. A single poller is shared by both so
// the count stays in sync without extra requests.

const SEEN_KEY = "kct.contact-events.seen";
const POLL_MS = 25_000;

let total = 0;
let seen = 0;
let loaded = false;
let clearWhenLoaded = false;
let timer: ReturnType<typeof setInterval> | null = null;
let inflight: Promise<void> | null = null;
let subscribers = 0;

const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function readSeen() {
  try {
    const value = Number(window.localStorage.getItem(SEEN_KEY));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function writeSeen() {
  try {
    window.localStorage.setItem(SEEN_KEY, String(total));
  } catch {
    // Private mode or a full quota: the badge just resets on reload.
  }
}

async function refresh() {
  if (inflight) return inflight;
  inflight = api
    .contactEvents(1)
    .then(({ data }) => {
      const next = data.stats?.total ?? 0;
      // A deletion can lower the total; never leave "seen" above it.
      if (next < seen) seen = next;
      total = next;
      loaded = true;
      // The Calls page asked to clear before the first count arrived.
      if (clearWhenLoaded) {
        clearWhenLoaded = false;
        seen = next;
        writeSeen();
      }
    })
    .catch(() => {
      // Offline or signed out: keep the last known number.
    })
    .finally(() => {
      inflight = null;
      emit();
    });
  return inflight;
}

function onVisibility() {
  if (!document.hidden) void refresh();
}

function start() {
  if (timer) return;
  void refresh();
  timer = setInterval(() => {
    if (!document.hidden) void refresh();
  }, POLL_MS);
  document.addEventListener("visibilitychange", onVisibility);
}

function stop() {
  if (subscribers > 0 || !timer) return;
  clearInterval(timer);
  timer = null;
  document.removeEventListener("visibilitychange", onVisibility);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return Math.max(0, total - seen);
}

/** Clear the badge: the admin has the Calls page open and can see the taps. */
export function markContactActivitySeen() {
  // Before the first count arrives, clear as soon as the poller answers.
  if (!loaded) {
    clearWhenLoaded = true;
    return;
  }
  if (seen === total) return;
  seen = total;
  writeSeen();
  emit();
}

/**
 * Number of Call / WhatsApp taps the admin has not seen yet.
 * Only polls for administrators; everyone else gets a constant 0.
 */
export function useContactActivity(enabled: boolean) {
  if (typeof window !== "undefined" && seen === 0) seen = readSeen();

  const unseen = useSyncExternalStore(subscribe, getSnapshot, () => 0);

  useEffect(() => {
    if (!enabled) return;
    subscribers += 1;
    start();
    return () => {
      subscribers -= 1;
      stop();
    };
  }, [enabled]);

  return unseen;
}
