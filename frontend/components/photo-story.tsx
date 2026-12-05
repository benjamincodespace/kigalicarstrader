"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Heart, Share2, X } from "lucide-react";

const STEP = 4000;

type StoryImage = { url: string };

/**
 * A full screen photo viewer shaped like a WhatsApp status: segmented progress
 * bars, the seller who posted the car at the top, swipe or tap left/right to
 * move, and the next photo after four seconds (the viewer closes after the
 * last one).
 *
 * On a phone the photo is the whole screen and the chrome floats over it; on a
 * laptop the same layout sits in a centred story frame with the page dimmed
 * behind it. A phone fits landscape photos so the whole car stays visible and
 * only fills with portrait ones; the laptop frame is always filled by the photo.
 */
export function PhotoStory({
  images,
  start,
  sellerName,
  sellerAvatar,
  posted,
  liked,
  onLike,
  onShare,
  onClose,
}: {
  images: StoryImage[];
  start: number;
  sellerName: string;
  sellerAvatar?: string;
  posted?: string;
  liked: boolean;
  onLike: () => void;
  onShare: () => void;
  onClose: (index: number) => void;
}) {
  const [index, setIndex] = useState(() => Math.min(Math.max(start, 0), Math.max(images.length - 1, 0)));
  const [paused, setPaused] = useState(false);
  // Portrait photos fill the screen; landscape ones are letterboxed whole.
  const [fillsWidth, setFillsWidth] = useState(false);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const swipedAtRef = useRef(0);
  const indexRef = useRef(index);
  indexRef.current = index;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const close = useCallback(() => closeRef.current(indexRef.current), []);

  const next = useCallback(() => {
    if (indexRef.current >= images.length - 1) {
      closeRef.current(indexRef.current);
      return;
    }
    setIndex(indexRef.current + 1);
  }, [images.length]);

  const prev = useCallback(() => {
    setIndex((current) => (current > 0 ? current - 1 : 0));
  }, []);

  // Every photo holds for four seconds, then the next one replaces it.
  useEffect(() => {
    if (paused || !images.length) return;
    const timer = window.setTimeout(() => {
      if (index >= images.length - 1) closeRef.current(index);
      else setIndex(index + 1);
    }, STEP);
    return () => window.clearTimeout(timer);
  }, [index, images.length, paused]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      else if (event.key === "ArrowRight") next();
      else if (event.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [close, next, prev]);

  const current = images[index];
  if (!current) return null;

  return (
    <>
      {/* Backdrop: the page stays visible behind the story frame on desktop. */}
      <div className="fixed inset-0 z-[60] bg-black md:bg-black/90 md:backdrop-blur-sm" aria-hidden />

      {/* Full bleed on a phone, a centred story frame on a laptop. */}
      <div className="fixed inset-0 z-[61] overflow-hidden bg-black text-white md:inset-auto md:left-1/2 md:top-1/2 md:h-[min(94vh,1100px)] md:w-[min(430px,calc(100vw-3rem))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[26px] md:border md:border-white/10 md:shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
        {/* The photo is the screen; nothing sits beside it. */}
        <div className="absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={current.url}
            src={current.url}
            alt=""
            onLoad={(event) => setFillsWidth(event.currentTarget.naturalHeight > event.currentTarget.naturalWidth)}
            className={`h-full w-full md:object-cover ${fillsWidth ? "object-cover" : "object-contain"}`}
          />
        </div>

        {/* Swipe or tap for the next photo; the chrome above stays clickable. */}
        <div
          className="absolute inset-0"
          onPointerDown={(event) => {
            setPaused(true);
            dragRef.current = { x: event.clientX, y: event.clientY };
          }}
          onPointerUp={(event) => {
            setPaused(false);
            const origin = dragRef.current;
            dragRef.current = null;
            if (!origin) return;
            const dx = event.clientX - origin.x;
            const dy = event.clientY - origin.y;
            // A deliberate sideways drag turns the page; anything smaller is a tap.
            if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
              swipedAtRef.current = Date.now();
              if (dx < 0) next();
              else prev();
            }
          }}
          onPointerCancel={() => {
            dragRef.current = null;
            setPaused(false);
          }}
          onPointerLeave={() => {
            dragRef.current = null;
            setPaused(false);
          }}
        >
          <button
            onClick={() => {
              // The drag already turned the page, so do not turn it twice.
              if (Date.now() - swipedAtRef.current < 400) return;
              prev();
            }}
            aria-label="Previous photo"
            className="absolute inset-y-0 left-0 w-[32%] cursor-default focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white/60"
          />
          <button
            onClick={() => {
              if (Date.now() - swipedAtRef.current < 400) return;
              next();
            }}
            aria-label="Next photo"
            className="absolute inset-y-0 right-0 w-[32%] cursor-default focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white/60"
          />
          <ChevronLeft className="pointer-events-none absolute left-2 top-1/2 hidden size-7 -translate-y-1/2 text-white/70 md:block" />
          <ChevronRight className="pointer-events-none absolute right-2 top-1/2 hidden size-7 -translate-y-1/2 text-white/70 md:block" />
        </div>

        {/* Progress and seller float over the top of the photo. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/70 via-black/30 to-transparent pb-8">
          <div className="flex gap-1 px-3 pt-[max(10px,env(safe-area-inset-top))]">
            {images.map((img, i) => (
              <span key={`${img.url}-${i}`} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/35">
                {i < index && <span className="block h-full w-full bg-white" />}
                {i === index && (
                  <span
                    key={index}
                    className="block h-full bg-white"
                    style={{
                      animation: `story-progress ${STEP}ms linear forwards`,
                      animationPlayState: paused ? "paused" : "running",
                    }}
                  />
                )}
              </span>
            ))}
          </div>

          <div className="pointer-events-auto flex items-center gap-3 px-3 pt-3">
            <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-white/20 ring-2 ring-white/30">
              {sellerAvatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={sellerAvatar} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="text-[15px] font-bold">{sellerName.slice(0, 1).toUpperCase()}</span>
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[16px] font-bold leading-tight drop-shadow">{sellerName}</p>
              {posted && <p className="text-[12.5px] text-white/70 drop-shadow">{posted}</p>}
            </div>
            <button
              onClick={close}
              aria-label="Close photos"
              className="grid size-9 shrink-0 place-items-center rounded-full bg-black/35 text-white backdrop-blur"
            >
              <X className="size-[18px]" />
            </button>
          </div>
        </div>

        {/* Like, counter and Share float over the bottom of the photo. */}
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-12">
          <button
            onClick={onLike}
            aria-pressed={liked}
            className="inline-flex items-center gap-2 rounded-full bg-white/15 px-5 py-3 text-[15px] font-semibold text-white backdrop-blur"
          >
            <Heart className={`size-5 ${liked ? "fill-white" : ""}`} /> {liked ? "Liked" : "Like"}
          </button>
          <span className="text-[11.5px] font-semibold text-white/70">
            {index + 1} / {images.length}
          </span>
          <button
            onClick={onShare}
            className="inline-flex items-center gap-2 rounded-full bg-white/15 px-5 py-3 text-[15px] font-semibold text-white backdrop-blur"
          >
            <Share2 className="size-5" /> Share
          </button>
        </div>
      </div>
    </>
  );
}
