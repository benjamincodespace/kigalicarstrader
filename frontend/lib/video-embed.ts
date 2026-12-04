import type { Video } from "./types";

/** Pretty names for the hosts a video link can point at. */
export const VIDEO_PLATFORMS: Record<string, string> = {
  youtube: "YouTube",
  tiktok: "TikTok",
  instagram: "Instagram",
  facebook: "Facebook",
  x: "X",
  vimeo: "Vimeo",
};

/**
 * Turns a saved link into a player address for the platforms that allow
 * embedding. Only a link is ever used — no video file is stored by the site.
 * Returns null when the link cannot be embedded and should just be opened.
 *
 * `autoplay` starts the clip muted, which is the only way browsers allow a
 * video to start by itself (and what a reels feed needs).
 */
export function videoEmbedSrc(
  video: Pick<Video, "url" | "platform">,
  { autoplay = false }: { autoplay?: boolean } = {},
): string | null {
  try {
    const url = new URL(video.url);
    const host = url.hostname.replace(/^www\./, "");
    if (video.platform === "youtube") {
      const id =
        host === "youtu.be"
          ? url.pathname.slice(1)
          : url.searchParams.get("v") ?? url.pathname.match(/\/(?:shorts|embed|live)\/([\w-]+)/)?.[1];
      if (!id) return null;
      if (!autoplay) return `https://www.youtube.com/embed/${id}`;
      return `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&playsinline=1&loop=1&playlist=${id}&rel=0`;
    }
    if (video.platform === "tiktok") {
      const id = url.pathname.match(/\/video\/(\d+)/)?.[1];
      return id ? `https://www.tiktok.com/embed/v2/${id}` : null;
    }
    if (video.platform === "instagram") {
      const match = url.pathname.match(/\/(p|reel|tv)\/([\w-]+)/);
      return match ? `https://www.instagram.com/${match[1]}/${match[2]}/embed` : null;
    }
    if (video.platform === "vimeo") {
      const id = url.pathname.match(/(\d+)/)?.[1];
      if (!id) return null;
      return autoplay
        ? `https://player.vimeo.com/video/${id}?autoplay=1&muted=1&loop=1`
        : `https://player.vimeo.com/video/${id}`;
    }
    if (video.platform === "facebook") {
      const href = encodeURIComponent(video.url);
      return `https://www.facebook.com/plugins/video.php?href=${href}${autoplay ? "&autoplay=1&mute=1" : ""}`;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Placeholder names the API writes when the admin adds a link without typing a
 * title. They are not the admin's words, so the feed never shows them.
 */
const PLACEHOLDER_TITLES = new Set([
  "instagram video",
  "youtube video",
  "tiktok video",
  "facebook video",
  "vimeo video",
  "x video",
]);

/** The title the admin typed for a clip, or "" when there is none. */
export function videoTitle(video: Pick<Video, "title">): string {
  const title = video.title?.trim() ?? "";
  return PLACEHOLDER_TITLES.has(title.toLowerCase()) ? "" : title;
}

/** TikTok and Instagram reels are tall; everything else plays 16:9. */
export function isVerticalVideo(platform: string): boolean {
  return platform === "tiktok" || platform === "instagram";
}
