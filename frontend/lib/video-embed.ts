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
 */
export function videoEmbedSrc(video: Pick<Video, "url" | "platform">): string | null {
  try {
    const url = new URL(video.url);
    const host = url.hostname.replace(/^www\./, "");
    if (video.platform === "youtube") {
      if (host === "youtu.be") return `https://www.youtube.com/embed/${url.pathname.slice(1)}`;
      const id = url.searchParams.get("v") ?? url.pathname.match(/\/(?:shorts|embed|live)\/([\w-]+)/)?.[1];
      return id ? `https://www.youtube.com/embed/${id}` : null;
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
      return id ? `https://player.vimeo.com/video/${id}` : null;
    }
    if (video.platform === "facebook") {
      return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(video.url)}`;
    }
    return null;
  } catch {
    return null;
  }
}

/** TikTok and Instagram reels are tall; everything else plays 16:9. */
export function isVerticalVideo(platform: string): boolean {
  return platform === "tiktok" || platform === "instagram";
}
