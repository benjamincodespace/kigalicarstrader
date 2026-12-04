"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ExternalLink, Loader2, Play } from "lucide-react";
import { api, ApiError, isOffline } from "@/lib/api";
import { VIDEO_PLATFORMS, isVerticalVideo, videoEmbedSrc } from "@/lib/video-embed";
import { useI18n } from "@/lib/i18n";
import type { Video } from "@/lib/types";

/**
 * The Shorts feed: every video link the administrator saved, played from the
 * platform it lives on. Nothing is downloaded or re-hosted here.
 */
export function VideoFeed() {
  const { t } = useI18n();
  const [videos, setVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    api
      .videos()
      .then(({ data }) => live && setVideos(data))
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

  return (
    <main className="app-column min-h-dvh bg-ink pb-28 text-white">
      <header className="sticky top-0 z-20 flex items-center gap-3 bg-ink/85 px-4 py-3 backdrop-blur-xl md:top-16">
        <Link href="/" aria-label={t("videos.back")} className="grid size-9 place-items-center rounded-full bg-white/10">
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-[16px] font-extrabold leading-tight">{t("videos.title")}</h1>
          <p className="text-[10px] text-white/50">{t("videos.subtitle")}</p>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[440px] px-3 pt-3 md:max-w-[1200px] md:px-6 md:pt-6">
        {loading && (
          <p className="mx-auto flex max-w-[560px] items-center justify-center gap-2 rounded-2xl bg-white/5 px-4 py-10 text-[11.5px] text-white/60">
            <Loader2 className="size-4 animate-spin" /> {t("videos.loading")}
          </p>
        )}

        {!loading && error && (
          <p role="alert" className="mx-auto max-w-[560px] rounded-2xl bg-white/5 px-4 py-8 text-center text-[11.5px] text-white/70">
            {error}
          </p>
        )}

        {!loading && !error && videos.length === 0 && (
          <div className="mx-auto max-w-[560px] rounded-2xl bg-white/5 px-4 py-12 text-center">
            <Play className="mx-auto size-8 text-white/35" />
            <p className="mt-3 text-[12px] font-bold">{t("videos.emptyTitle")}</p>
            <p className="mt-1 text-[10.5px] text-white/50">{t("videos.emptyBody")}</p>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {videos.map((video) => {
          const src = videoEmbedSrc(video);
          const vertical = isVerticalVideo(video.platform);
          return (
            <article key={video.id} className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
              <div className={`relative w-full ${vertical ? "aspect-[9/14] max-h-[72vh]" : "aspect-video"}`}>
                {src ? (
                  <iframe
                    src={src}
                    title={video.title}
                    loading="lazy"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                    allowFullScreen
                    className="absolute inset-0 h-full w-full"
                  />
                ) : video.platform === "x" ? (
                  <a
                    href={video.url}
                    target="_blank"
                    rel="noreferrer"
                    className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white"
                  >
                    <Play className="size-9" />
                    <span className="text-[11.5px] font-bold">
                      {t("videos.openOn", { platform: VIDEO_PLATFORMS[video.platform] ?? "site" })}
                    </span>
                  </a>
                ) : (
                  // Short links are resolved to their post, so a clip without a
                  // player belongs to a private or removed post: never send the
                  // buyer off the site for TikTok, Instagram or the rest.
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-white/70">
                    <Play className="size-8" />
                    <span className="text-[11px] font-semibold leading-snug">{t("videos.unavailable")}</span>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-extrabold">{video.title}</p>
                  <p className="text-[9.5px] uppercase tracking-[0.14em] text-white/40">
                    {VIDEO_PLATFORMS[video.platform] ?? video.platform}
                  </p>
                </div>
                <a
                  href={video.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t("videos.openOriginal")}
                  className="grid size-8 shrink-0 place-items-center rounded-full text-white/60 hover:bg-white/10"
                >
                  <ExternalLink className="size-4" />
                </a>
              </div>
            </article>
          );
        })}
        </div>
      </div>
    </main>
  );
}
