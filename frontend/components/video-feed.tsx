"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ExternalLink, Loader2, Play } from "lucide-react";
import { api, ApiError, isOffline } from "@/lib/api";
import { VIDEO_PLATFORMS, videoEmbedSrc } from "@/lib/video-embed";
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

  function scrollToNext() {
    const nodes = Array.from(slides.current.values());
    const index = nodes.findIndex((node) => node.dataset.videoId === activeId);
    const next = nodes[index + 1] ?? nodes[0];
    next?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <main
      ref={scroller}
      className="relative h-[100dvh] w-full snap-y snap-mandatory overflow-y-auto overscroll-contain bg-black text-white no-scrollbar"
    >
      {/* Phones only: on a desktop the top nav already carries the back link
          and the page name, and the overlay would sit on the clip. */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center gap-3 bg-[linear-gradient(180deg,rgba(0,0,0,0.75),transparent)] px-4 pb-8 pt-4 md:hidden">
        <Link
          href="/"
          aria-label={t("videos.back")}
          className="pointer-events-auto grid size-10 place-items-center rounded-full bg-white/15 backdrop-blur-md"
        >
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-[17px] font-extrabold leading-tight drop-shadow">{t("videos.title")}</h1>
          <p className="text-[10.5px] text-white/60">{t("videos.subtitle")}</p>
        </div>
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

      {videos.map((video) => {
        const active = video.id === activeId;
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
                  <iframe
                    src={src}
                    title={video.title}
                    scrolling="no"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                    allowFullScreen
                    className="absolute inset-x-0 -top-[54px] h-[calc(100%+54px)] w-full border-0"
                  />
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

            {/* Desktop: a panel beside the clip, so the title and controls sit
                next to the video instead of floating at the screen edge. */}
            <aside className="hidden w-[300px] shrink-0 flex-col justify-center gap-3 lg:flex xl:w-[360px]">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">
                {VIDEO_PLATFORMS[video.platform] ?? video.platform}
              </p>
              <h2 className="text-[22px] font-extrabold leading-snug lg:text-[26px]">{video.title}</h2>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={scrollToNext}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-[12px] font-bold text-black transition hover:bg-white/90"
                >
                  <Play className="size-3.5" /> {t("videos.next")}
                </button>
                <a
                  href={video.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-white/25 px-4 text-[12px] font-bold text-white/80 transition hover:border-white/50 hover:text-white"
                >
                  <ExternalLink className="size-3.5" /> {t("videos.openOriginal")}
                </a>
              </div>
            </aside>

            {/* Phones: caption and the original post, laid over the clip like a reel. */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-[linear-gradient(0deg,rgba(0,0,0,0.85),transparent)] px-4 pb-24 pt-16 lg:hidden">
              <div className="flex items-end gap-3">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[14px] font-extrabold leading-snug drop-shadow">{video.title}</p>
                  <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/55">
                    {VIDEO_PLATFORMS[video.platform] ?? video.platform}
                  </p>
                </div>
                <a
                  href={video.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t("videos.openOriginal")}
                  className="pointer-events-auto mb-1 grid size-10 shrink-0 place-items-center rounded-full bg-white/15 backdrop-blur-md"
                >
                  <ExternalLink className="size-4" />
                </a>
              </div>
              {/* The last clip loops back to the first, like a feed. */}
              <button
                type="button"
                onClick={scrollToNext}
                className="pointer-events-auto mt-3 inline-flex h-8 items-center gap-1.5 rounded-full bg-white/15 px-3 text-[10.5px] font-bold backdrop-blur-md"
              >
                <Play className="size-3" /> {t("videos.next")}
              </button>
            </div>
          </section>
        );
      })}
    </main>
  );
}
