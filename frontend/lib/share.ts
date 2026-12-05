"use client";

export type ShareOutcome = "shared" | "copied" | "dismissed" | "failed";

export type ShareInput = {
  /** Site-relative path, so the shared link never carries filter or tracking query strings. */
  path: string;
  title: string;
  text?: string;
  /** A public http(s) image; the sheet receives it as a file when the browser allows. */
  image?: string | null;
};

/**
 * Absolute URL on the host the reader is using: production, a preview or
 * localhost. Callers pass the canonical path instead of reading
 * window.location.href, so filters and tracking parameters never travel with a
 * shared listing.
 */
export function shareUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = typeof window === "undefined" ? "" : window.location.origin;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

async function fetchImageFile(url: string | null | undefined, name: string): Promise<File | null> {
  // A stored photo is a site path (" /api/v1/media/…"); resolve it against the
  // origin the reader is on so the share sheet can attach the actual car photo
  // instead of a link only. Anything else that is not a public http(s) address
  // is dropped, so a private id never travels with a shared listing.
  const value = url?.trim();
  if (!value) return null;
  const absolute = /^https?:\/\//i.test(value)
    ? value
    : value.startsWith("/") && typeof window !== "undefined"
      ? `${window.location.origin}${value}`
      : "";
  if (!absolute) return null;
  try {
    const res = await fetch(absolute, { mode: "cors" });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) return null;
    const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
    const safe = name.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "car";
    return new File([blob], `${safe}.${ext}`, { type: blob.type });
  } catch {
    // A cross-origin image without CORS headers still shares as a plain link.
    return null;
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* clipboard permission may be denied; try the legacy path below */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Opens the system share sheet for a page, preferring a photo of the thing
 * being shared, and copies the canonical link when the browser has no sheet.
 * Every share icon on the site uses this so the link and its Open Graph
 * preview always match the page the reader is on.
 */
export async function sharePage({ path, title, text, image }: ShareInput): Promise<ShareOutcome> {
  const url = shareUrl(path);
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const file = await fetchImageFile(image, title);
      if (file && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title, text: text ?? title, url });
        return "shared";
      }
      await navigator.share({ title, text: text ?? title, url });
      return "shared";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return "dismissed";
      // A browser that refuses the sheet still gets the copy fallback.
    }
  }
  return (await copyText(url)) ? "copied" : "failed";
}
