"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, ChevronUp, Loader2, Play } from "lucide-react";
import { api, ApiError, isOffline } from "@/lib/api";
import { VIDEO_PLATFORMS, videoEmbedSrc, videoTitle } from "@/lib/video-embed";
import { useI18n } from "@/lib/i18n";
import type { Video } from "@/lib/types";

/**
 * The Shorts feed: one video fills the screen at a time, scrolling snaps from
 * clip to clip, and the visible clip starts playing muted by itself. Videos
 * still run on their own platform — only the link is stored here.
 */
export function VideoFeed() {
  const { t } = useI18n();
  const [videos, setVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const slides = useRef(new Map<string, HTMLElement>());
  const scroller = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let live = true;
    api
      .videos()
      .then(({ data }) => {
        if (!live) return;
        // Only Instagram reels are shown; older links stay in the admin list
        // where they can still be removed.
        const reels = data.filter((video) => video.platform === "instagram");
        setVideos(reels);
        setActiveId((current) => current ?? reels[0]?.id ?? null);
      })
      .catch((err) => {
        if (!live) return;
        setError(
          isOffline(err)
            ? t("videos.offline")
            : err instanceof ApiError
              ? err.message
              : t("videos.failed"),
        );
      })
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [t]);

  // The slide covering most of the screen is the one allowed to load, so the
  // next clip is not buffering in the background.
  useEffect(() => {
    if (!videos.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const id = entry.target.getAttribute("data-video-id");
            if (id) setActiveId(id);
          }
        });
      },
      { threshold: 0.6 },
    );
    slides.current.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [videos]);

  const registerSlide = useCallback((id: string, element: HTMLElement | null) => {
    if (element) slides.current.set(id, element);
    else slides.current.delete(id);
  }, []);

  // The last clip is not the end of the feed: one more swipe (or wheel turn)
  // wraps back to the first video, so the shorts keep repeating.
  useEffect(() => {
    const el = scroller.current;
    if (!el || videos.length < 2) return;
    let startY: number | null = null;
    let wrapping = false;

    const atEnd = () => el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
    const wrap = () => {
      wrapping = true;
      el.scrollTo({ top: 0, behavior: "smooth" });
      window.setTimeout(() => {
        wrapping = false;
      }, 700);
    };

    const onTouchStart = (event: TouchEvent) => {
      startY = event.touches[0]?.clientY ?? null;
    };
    const onTouchMove = (event: TouchEvent) => {
      if (wrapping || startY === null || !atEnd()) return;
      const y = event.touches[0]?.clientY ?? startY;
      // A finger moving up the screen is asking for the next clip.
      if (startY - y > 24) {
        event.preventDefault();
        wrap();
      }
    };
    const onTouchEnd = () => {
      startY = null;
    };
    const onWheel = (event: WheelEvent) => {
      if (wrapping || event.deltaY <= 0 || !atEnd()) return;
      event.preventDefault();
      wrap();
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("wheel", onWheel);
    };
  }, [videos.length]);

  function scrollToNext() {
    const nodes = Array.from(slides.current.values());
    const index = nodes.findIndex((node) => node.dataset.videoId === activeId);
    const next = nodes[index + 1] ?? nodes[0];
    next?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function scrollToPrevious() {
    const nodes = Array.from(slides.current.values());
    const index = nodes.findIndex((node) => node.dataset.videoId === activeId);
    // The first clip wraps round to the last one for the same reason.
    const previous = index <= 0 ? nodes[nodes.length - 1] : nodes[index - 1];
    previous?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <main
      ref={scroller}
      className="relative h-[100dvh] w-full snap-y snap-mandatory overflow-y-auto overscroll-contain bg-black text-white no-scrollbar"
    >
      {/* Phones only. Just a back arrow: no title, caption or buttons are
          painted over the clip, so the reel shows nothing but the video. */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center px-4 pt-4 md:hidden">
        <Link
          href="/"
          aria-label={t("videos.back")}
          className="pointer-events-auto grid size-9 place-items-center rounded-full bg-black/35 text-white backdrop-blur-md"
        >
          <ArrowLeft className="size-5" />
        </Link>
      </header>

      {loading && (
        <div className="grid h-[100dvh] place-items-center">
          <p className="flex items-center gap-2 text-[12px] text-white/60">
            <Loader2 className="size-4 animate-spin" /> {t("videos.loading")}
          </p>
        </div>
      )}

      {!loading && error && (
        <div className="grid h-[100dvh] place-items-center px-8">
          <p role="alert" className="text-center text-[12px] text-white/70">
            {error}
          </p>
        </div>
      )}

      {!loading && !error && videos.length === 0 && (
        <div className="grid h-[100dvh] place-items-center px-8 text-center">
          <div>
            <Play className="mx-auto size-10 text-white/30" />
            <p className="mt-4 text-[13px] font-bold">{t("videos.emptyTitle")}</p>
            <p className="mt-1 text-[11px] text-white/50">{t("videos.emptyBody")}</p>
          </div>
        </div>
      )}

      {videos.map((video, index) => {
        const active = video.id === activeId;
        const hasPrevious = index > 0;
        const title = videoTitle(video);
        const src = videoEmbedSrc(video, { autoplay: true });
        return (
          <section
            key={video.id}
            data-video-id={video.id}
            ref={(element) => registerSlide(video.id, element)}
            className="relative flex h-[100dvh] w-full snap-start snap-always items-center justify-center gap-10 overflow-hidden bg-black"
          >
            <div className="relative flex h-full items-center justify-center md:h-[calc(100%-8rem)]">
            {src ? (
              active ? (
                // Instagram wraps every embed with its own 54px header and a
                // "View more on Instagram" strip under the clip. The crop window
                // hides both, so the clip alone is on screen — no black bars
                // from Instagram around the video.
                <div className="relative aspect-[4/5] h-full shrink-0 overflow-hidden bg-black md:rounded-2xl md:ring-1 md:ring-white/10">
                  {video.playbackUrl ? (
                    // A direct video file the browser can play itself, so it
                    // auto-plays muted and advances to the next clip on end.
                    <video
                      src={video.playbackUrl}
                      title={title || video.title}
                      autoPlay
                      muted
                      playsInline
                      onEnded={scrollToNext}
                      className="absolute inset-0 h-full w-full object-cover md:scale-110 xl:scale-[1.22]"
                    />
                  ) : (
                    <iframe
                      src={src}
                      title={video.title}
                      scrolling="no"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                      allowFullScreen
                      className="absolute inset-x-0 -top-[54px] h-[calc(100%+54px)] w-full origin-center border-0 md:scale-110 xl:scale-[1.22]"
                    />
                  )}
                </div>
              ) : (
                <div className="grid aspect-[4/5] h-full place-items-center bg-black text-white/30">
                  <Play className="size-10" />
                </div>
              )
            ) : video.platform === "x" ? (
              <a
                href={video.url}
                target="_blank"
                rel="noreferrer"
                className="flex h-full w-full flex-col items-center justify-center gap-3 px-8 text-center"
              >
                <Play className="size-11" />
                <span className="text-[12.5px] font-bold">
                  {t("videos.openOn", { platform: VIDEO_PLATFORMS[video.platform] ?? "site" })}
                </span>
              </a>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-8 text-center text-white/70">
                <Play className="size-10" />
                <span className="text-[12px] font-semibold leading-snug">{t("videos.unavailable")}</span>
              </div>
            )}

            </div>

            {/* Desktop: the YouTube-style clip stepper beside the video. Up
                takes you to the previous clip, down to the next; nothing else
                is painted next to the clip. */}
            <div className="hidden shrink-0 flex-col items-center gap-3 lg:flex">
              <button
                type="button"
                onClick={scrollToPrevious}
                disabled={!hasPrevious}
                aria-label={t("videos.previous")}
                title={t("videos.previous")}
                className="grid size-11 place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/20 backdrop-blur transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-25"
              >
                <ChevronUp className="size-5" strokeWidth={2.4} />
              </button>
              <button
                type="button"
                onClick={scrollToNext}
                aria-label={t("videos.next")}
                title={t("videos.next")}
                className="grid size-11 place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/20 backdrop-blur transition hover:bg-white/20"
              >
                <ChevronDown className="size-5" strokeWidth={2.4} />
              </button>
            </div>

            {/* Phones: the admin's own title in one small line at the bottom
                edge. Clips the admin left unnamed show no text at all. */}
            {title && (
              <p
                className={`pointer-events-none absolute inset-x-0 bottom-[4.75rem] z-10 px-6 text-center text-[10.5px] font-semibold leading-snug tracking-wide text-white/70 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] lg:bottom-6 ${
                  active ? "opacity-100" : "opacity-0"
                }`}
              >
                {title}
              </p>
            )}

          </section>
        );
      })}
    </main>
  );
}
