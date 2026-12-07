"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { BrokenPhoto } from "@/components/broken-photo";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import type { Announcement } from "@/lib/types";

// Dismissed posts are remembered on this device only: no account is needed to
// read an announcement, so there is nowhere on the server to record it.
const DISMISSED_KEY = "kct:announcements-dismissed";

function dismissedIDs(): string[] {
  try {
    const raw = window.localStorage.getItem(DISMISSED_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/**
 * One post, read like a social update: who wrote it, the text with a "See more"
 * when it does not fit, then the photo. "See more" is shown only when the text
 * is really clipped, so a two-line update never carries a dead control.
 */
function AnnouncementCard({ item, onDismiss }: { item: Announcement; onDismiss: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [clipped, setClipped] = useState(false);
  // A photo that cannot be loaded simply disappears; a post must not be a
  // broken-image icon when its text is the point.
  const [photoBroken, setPhotoBroken] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const textRef = useRef<HTMLParagraphElement | null>(null);

  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el) return;
    const check = () => {
      // While expanded the clamp is off, so measuring would always say it fits.
      if (!open) setClipped(el.scrollHeight > el.clientHeight + 1);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [item.text, open]);

  const initial = item.authorName.trim().charAt(0).toUpperCase() || "K";

  return (
    <article className="relative rounded-2xl border border-white/15 bg-white p-3.5 text-ink shadow-[0_10px_30px_rgba(0,0,0,0.35)] md:p-4">
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="Hide this announcement"
        className="absolute right-1.5 top-1.5 grid size-8 place-items-center rounded-full text-ink/45 transition hover:bg-black/5 active:scale-90"
      >
        <X className="size-4" strokeWidth={2.4} />
      </button>

      <div className="flex items-center gap-2.5 pr-8">
        {item.authorAvatarUrl && !avatarBroken ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.authorAvatarUrl}
            alt=""
            onError={() => setAvatarBroken(true)}
            className="size-8 shrink-0 rounded-full border border-ink/10 object-cover"
          />
        ) : (
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-[12px] font-extrabold text-white">
            {initial}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-[12.5px] font-extrabold leading-tight">{item.authorName}</p>
          <p className="mt-0.5 text-[9.5px] text-ink/45">{timeAgo(item.createdAt)}</p>
        </div>
      </div>

      <p
        ref={textRef}
        className={`mt-2.5 whitespace-pre-line text-[13px] leading-[1.4] text-ink ${open ? "" : "line-clamp-6"}`}
      >
        {item.text}
      </p>
      {clipped && (
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="mt-1 text-[11.5px] font-semibold text-ink/45 transition hover:text-ink"
        >
          {open ? "See less" : "See more"}
        </button>
      )}

      {item.imageUrl &&
        (photoBroken ? (
          <BrokenPhoto className="mt-2.5 h-36 w-full overflow-hidden rounded-xl" label="Photo unavailable" />
        ) : (
          <div className="mt-2.5 overflow-hidden rounded-xl bg-black/5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={item.imageUrl}
              alt=""
              loading="lazy"
              onError={() => setPhotoBroken(true)}
              className="max-h-[420px] w-full object-cover md:max-h-[460px]"
            />
          </div>
        ))}
    </article>
  );
}

/**
 * The administrator's announcements, shown under the search box. On desktop the
 * same cards sit two to a row, so a phone-sized card is never stretched into one
 * very long line.
 */
export function AnnouncementFeed() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);

  useEffect(() => setDismissed(dismissedIDs()), []);

  useEffect(() => {
    let live = true;
    api
      .announcements()
      .then(({ data }) => {
        if (live && Array.isArray(data)) setItems(data);
      })
      // An announcement is an extra: a failed read must leave the page as it was.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const shown = items.filter((item) => !dismissed.includes(item.id));
  if (shown.length === 0) return null;

  function dismiss(id: string) {
    const next = [...new Set([...dismissed, id])].slice(-100);
    setDismissed(next);
    try {
      window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
    } catch {
      // Private mode: the card stays dismissed for this visit only.
    }
  }

  return (
    <section aria-label="Announcements" className="mt-5 md:mt-8">
      <div className="grid gap-3 px-4 md:grid-cols-2 md:items-start md:gap-4 md:px-10 lg:pl-px lg:pr-12">
        {shown.map((item) => (
          <AnnouncementCard key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </section>
  );
}
