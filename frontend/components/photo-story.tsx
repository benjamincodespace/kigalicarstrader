"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, Heart, Share2, Volume2, VolumeX, X } from "lucide-react";

import { useSiteSettings } from "@/lib/site-settings";

const STEP = 4000;
/** How far a photo has to be dragged before letting go dismisses the story. */
const DRAG_OUT = 110;
/** A quick flick dismisses even when the story has barely moved (px per ms). */
const FLICK_VELOCITY = 0.6;
/** ...but not a tiny jitter that happens to be quick. */
const FLICK_MIN = 24;
/** Letting go after this long a pause is never a flick. */
const FLICK_STALE = 120;
/** Exit animation length, and the shorter fade used for reduced motion. */
const EXIT_MS = 300;
const EXIT_FADE_MS = 120;
/** Kept for when the administrator has not added any music link yet. */
const DEFAULT_STORY_TRACK = "https://cdn.pixabay.com/audio/2025/01/09/audio_717ba964c0.mp3";

/** The track the last story played, so the next one picks a different link. */
let lastStoryTrack = "";

/** Chooses one of the admin's links, avoiding the previous one when possible. */
function pickStoryTrack(links: string[] | undefined): string {
  const list = [...new Set((links ?? []).map((link) => link.trim()).filter(Boolean))];
  if (list.length === 0) return DEFAULT_STORY_TRACK;
  if (list.length === 1) return list[0];
  const fresh = list.filter((link) => link !== lastStoryTrack);
  const choice = fresh[Math.floor(Math.random() * fresh.length)] ?? list[0];
  lastStoryTrack = choice;
  return choice;
}

/** True when the visitor asked their system for less animation. */
function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return reduced;
}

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
 *
 * Closing — the X button, Escape, dragging the story up or down, or flicking it
 * — slides the card away before the viewer unmounts, so it never blinks out.
 * Visitors who ask for reduced motion get no slide or rise, only a short fade.
 *
 * A looping track from Pixabay streams while the photos are open and stops when
 * the viewer closes.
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
  // One of the admin's links, streamed; different from the last story's track.
  const { settings } = useSiteSettings();
  const [track] = useState(() => pickStoryTrack(settings.storyMusic));
  const [paused, setPaused] = useState(false);
  // Portrait photos fill the screen; landscape ones are letterboxed whole.
  const [fillsWidth, setFillsWidth] = useState(false);
  const reduceMotion = usePrefersReducedMotion();
  // Reduced motion users skip the rise and simply see the story appear.
  const [shown, setShown] = useState(reduceMotion);
  const [closing, setClosing] = useState(false);
  const [dragY, setDragY] = useState(0);
  // Kept in state so the choice holds for as long as the story stays open.
  const [muted, setMuted] = useState(false);
  const reduceRef = useRef(reduceMotion);
  reduceRef.current = reduceMotion;
  const dragRef = useRef<{
    x: number;
    y: number;
    axis: "none" | "x" | "y";
    lastY: number;
    lastT: number;
    vy: number;
  } | null>(null);
  const swipedAtRef = useRef(0);
  const closingRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const indexRef = useRef(index);
  indexRef.current = index;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const close = useCallback(() => closeRef.current(indexRef.current), []);

  // Run the exit animation first, then hand control back to the listing.
  const dismiss = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setPaused(true);
    setClosing(true);
    audioRef.current?.pause();
    const exitMs = reduceRef.current ? EXIT_FADE_MS : EXIT_MS;
    window.setTimeout(() => closeRef.current(indexRef.current), exitMs);
  }, []);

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

  // Start just below position so the card can rise into place.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setShown(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  // The track starts with the story (the tap that opened it allows playback)
  // and stops as soon as the viewer goes away.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = 0.6;
    void audio.play().catch(() => {});
    return () => audio.pause();
  }, []);

  // Every photo holds for four seconds, then the next one replaces it.
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.muted = muted;
  }, [muted]);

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
      if (event.key === "Escape") dismiss();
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
  }, [dismiss, next, prev]);

  const current = images[index];
  if (!current) return null;

  const dragged = Math.abs(dragY);
  const frameStyle: CSSProperties = closing
    ? reduceMotion
      ? { opacity: 0, transition: `opacity ${EXIT_FADE_MS}ms linear` }
      : {
          transform: "translateY(24px) scale(0.9)",
          opacity: 0,
          transition: `transform ${EXIT_MS}ms cubic-bezier(0.4, 0, 1, 1), opacity 220ms ease-in`,
        }
    : dragY !== 0
      ? {
          transform: `translateY(${dragY}px) scale(${1 - Math.min(dragged / 4000, 0.06)})`,
          opacity: 1 - Math.min(dragged / 700, 0.55),
        }
      : reduceMotion
        ? { opacity: 1 }
        : {
            transform: shown ? "translateY(0) scale(1)" : "translateY(32px) scale(0.94)",
            opacity: shown ? 1 : 0,
            transition: "transform 340ms cubic-bezier(0.16, 1, 0.3, 1), opacity 240ms ease-out",
          };

  return (
    <>
      {/* Streamed, never a downloaded file; removed with the viewer. */}
      <audio ref={audioRef} src={track} loop preload="auto" />

      {/* Backdrop: the page stays visible behind the story frame on desktop. */}
      <div
        className={`fixed inset-0 z-[60] bg-black transition-opacity duration-300 motion-reduce:transition-none md:bg-black/90 md:backdrop-blur-sm ${
          closing ? "opacity-0" : "opacity-100"
        }`}
        aria-hidden
      />

      {/* Full bleed on a phone, a centred story frame on a laptop. */}
      <div
        className={`fixed inset-0 z-[61] md:inset-auto md:left-1/2 md:top-1/2 md:h-[min(94vh,1100px)] md:w-[min(430px,calc(100vw-3rem))] md:-translate-x-1/2 md:-translate-y-1/2 ${
          closing ? "pointer-events-none" : ""
        }`}
      >
        <div
          className="relative h-full w-full overflow-hidden bg-black text-white md:rounded-[26px] md:border md:border-white/10 md:shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
          style={frameStyle}
        >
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

          {/* Drag up or down to dismiss, drag or tap sideways to change photo. */}
          <div
            className="absolute inset-0"
            onPointerDown={(event) => {
              setPaused(true);
              dragRef.current = {
                x: event.clientX,
                y: event.clientY,
                axis: "none",
                lastY: event.clientY,
                lastT: event.timeStamp,
                vy: 0,
              };
            }}
            onPointerMove={(event) => {
              const origin = dragRef.current;
              if (!origin) return;
              const dx = event.clientX - origin.x;
              const dy = event.clientY - origin.y;
              if (origin.axis === "none" && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
                origin.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
                origin.lastY = event.clientY;
                origin.lastT = event.timeStamp;
              }
              if (origin.axis === "y") {
                setDragY(dy);
                // Track how fast the finger moves, smoothed over a few samples.
                const dt = event.timeStamp - origin.lastT;
                if (dt > 0) {
                  const instant = dt > FLICK_STALE ? 0 : (event.clientY - origin.lastY) / dt;
                  origin.vy = 0.6 * origin.vy + 0.4 * instant;
                  origin.lastY = event.clientY;
                  origin.lastT = event.timeStamp;
                }
              }
            }}
            onPointerUp={(event) => {
              setPaused(false);
              const origin = dragRef.current;
              dragRef.current = null;
              if (!origin) return;
              const dx = event.clientX - origin.x;
              const dy = event.clientY - origin.y;
              if (origin.axis === "y") {
                // A short, fast drag counts as a flick and dismisses too.
                const flick =
                  Math.abs(origin.vy) > FLICK_VELOCITY &&
                  event.timeStamp - origin.lastT < FLICK_STALE &&
                  Math.abs(dy) > FLICK_MIN;
                if (Math.abs(dy) > DRAG_OUT || flick) {
                  dismiss();
                  return;
                }
                setDragY(0);
              }
              // A deliberate sideways drag turns the page; anything smaller is a tap.
              if (origin.axis === "x" && Math.abs(dx) > 45) {
                swipedAtRef.current = Date.now();
                if (dx < 0) next();
                else prev();
                return;
              }
              // Any real drag should not also count as a tap on the photo.
              if (origin.axis !== "none") swipedAtRef.current = Date.now();
            }}
            onPointerCancel={() => {
              dragRef.current = null;
              setDragY(0);
              setPaused(false);
            }}
            onPointerLeave={() => {
              dragRef.current = null;
              setDragY(0);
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
                onClick={() => setMuted((current) => !current)}
                aria-label={muted ? "Unmute story music" : "Mute story music"}
                aria-pressed={muted}
                className="grid size-9 shrink-0 place-items-center rounded-full bg-black/35 text-white backdrop-blur transition active:scale-90"
              >
                {muted ? <VolumeX className="size-[18px]" /> : <Volume2 className="size-[18px]" />}
              </button>
              <button
                onClick={dismiss}
                aria-label="Close photos"
                className="grid size-9 shrink-0 place-items-center rounded-full bg-black/35 text-white backdrop-blur transition active:scale-90"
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
              className="inline-flex items-center gap-2 rounded-full bg-white/15 px-5 py-3 text-[15px] font-semibold text-white backdrop-blur transition active:scale-95"
            >
              <Heart className={`size-5 ${liked ? "fill-white" : ""}`} /> {liked ? "Liked" : "Like"}
            </button>
            <span className="text-[11.5px] font-semibold text-white/70">
              {index + 1} / {images.length}
            </span>
            <button
              onClick={onShare}
              className="inline-flex items-center gap-2 rounded-full bg-white/15 px-5 py-3 text-[15px] font-semibold text-white backdrop-blur transition active:scale-95"
            >
              <Share2 className="size-5" /> Share
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
