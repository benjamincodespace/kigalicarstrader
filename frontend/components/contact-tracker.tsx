"use client";

import { useEffect } from "react";
import { api } from "@/lib/api";

// Watches every link on the page: a tap on a phone number or a WhatsApp chat is
// recorded with the page it happened on, so the admin tracker shows how visitors
// actually reach the business.
export function ContactTracker() {
  useEffect(() => {
    function onClick(event: MouseEvent) {
      const target = event.target as Element | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute("href") ?? "";
      const channel = href.startsWith("tel:")
        ? "call"
        : /wa\.me|api\.whatsapp\.com|whatsapp:\/\//i.test(href)
          ? "whatsapp"
          : null;
      if (!channel) return;
      // Fire and forget: a failed record must never block the call or chat.
      const path = window.location.pathname + window.location.search;
      // On a car page the tap is also that listing's own contact stat.
      const listing = /^\/cars\/([a-f0-9]{24})$/.exec(window.location.pathname);
      void api.trackContact(channel, path, listing?.[1]).catch(() => undefined);
    }
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  return null;
}
