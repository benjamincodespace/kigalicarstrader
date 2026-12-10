import { getSessionToken } from "./session";
import type {
  AdminDashboardStats,
  Announcement,
  AnalyticsOverview,
  CommentItem,
  ContactEvent,
  ContactStats,
  B2StorageCheck,
  Meta,
  NotificationItem,
  NotificationPreferences,
  PublicUser,
  SavedSearch,
  SiteSettings,
  ListingDraft,
  RatingSummary,
  CommentPage,
  DislikedVehicle,
  ReportItem,
  ReviewItem,
  UploadParams,
  Vehicle,
  VehicleDetail,
  Video,
} from "./types";

const BASE = "/api/v1";
const REQUEST_TIMEOUT_MS = 25_000;

export class ApiError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string>;

  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/** True when the API answered 401: the request needs a session that expired. */
export function isSessionExpired(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401;
}

/**
 * The message for a failed image upload. The upload signature sits behind the
 * session, so a 401 there means the sign-in expired, not that the photo was
 * refused; "the photo could not be uploaded" sends people to retry a photo
 * that was never the problem.
 */
export function uploadErrorMessage(err: unknown, fallback: string): string {
  if (isSessionExpired(err)) {
    return "Your session expired before the photo could be uploaded.";
  }
  return err instanceof ApiError ? err.message : fallback;
}

/** True when the API says the listing is already gone, which is not a failure. */
export function isAlreadyDeleted(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404;
}

/**
 * The reason a delete failed, phrased so the person can act on it. The delete
 * button used to show one sentence for every cause ("Please try again"), which
 * told a signed-out admin to retry a request that can never succeed.
 */
export function deleteMessage(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback;
  switch (err.status) {
    case 401:
      return "Your session expired — sign in again, then delete the listing.";
    case 403:
      return "Only the seller or an administrator can delete this listing.";
    case 429:
      return "Too many requests right now. Wait a minute and try again.";
    default:
      return err.status >= 500 ? `${err.message} (HTTP ${err.status})` : err.message || fallback;
  }
}

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: Meta;
  error?: { code: string; message: string; fields?: Record<string, string> };
}

/**
 * Stored photos are relative links under `/api/v1/media/`. For a while the API
 * answered each of those with a permanent (301) redirect to the B2 public
 * address, and when that address was wrong every photo looked broken. Fixing
 * the API was not enough for phones that had loaded the broken version: a
 * browser keeps a permanent redirect, so Safari went straight to the dead
 * storage address and never asked the API again, while a computer that had not
 * cached them showed the photo normally.
 *
 * The version marker gives each link a cache entry of its own, so every device
 * asks the API once more instead of reusing a redirect it remembered.
 */
const MEDIA_PREFIX = "/api/v1/media/";
const MEDIA_VERSION = "?v=2";

function versionMediaURLs<T>(value: T): T {
  if (typeof value === "string") {
    return (value.startsWith(MEDIA_PREFIX) && !value.includes("?") ? value + MEDIA_VERSION : value) as unknown as T;
  }
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      const mapped = versionMediaURLs(item);
      if (mapped !== item) changed = true;
      return mapped;
    });
    return (changed ? next : value) as unknown as T;
  }
  if (value && typeof value === "object") {
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const mapped = versionMediaURLs(item);
      if (mapped !== item) changed = true;
      out[key] = mapped;
    }
    return (changed ? out : value) as unknown as T;
  }
  return value;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<{ data: T; meta?: Meta }> {
  // The httpOnly cookie is the primary session. Some environments drop it
  // (embedded previews, strict privacy modes, a proxy that strips Set-Cookie),
  // so the token from the login response rides along as a fallback.
  const token = getSessionToken();
  // The API sleeps when it is idle, and its first request can then take several
  // seconds. Past this limit the visitor gets a message they can act on instead
  // of a page that waits with no end.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...init,
      credentials: "include",
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers ?? {}),
      },
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new ApiError(504, "timeout", "The server is slow. Wait a moment and try again.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 204) return { data: undefined as T };

  const text = await res.text();
  let body: Envelope<T> | null = null;
  try {
    body = text ? (JSON.parse(text) as Envelope<T>) : null;
  } catch {
    body = null;
  }

  if (!res.ok || !body?.success) {
    throw new ApiError(
      res.status,
      body?.error?.code ?? "request_failed",
      body?.error?.message ?? "The request could not be completed",
      body?.error?.fields,
    );
  }
  return { data: versionMediaURLs(body.data), meta: body.meta };
}

export const api = {
  // auth
  signup: (input: { name: string; phone: string; password: string }) =>
    request<{ user: PublicUser; token: string }>("/auth/signup", { method: "POST", body: JSON.stringify(input) }),
  registerAdmin: (input: { name: string; phone: string; password: string; superKey: string }) =>
    request<{ user: PublicUser; token: string }>("/auth/register", { method: "POST", body: JSON.stringify(input) }),
  login: (input: { phone: string; password: string }) =>
    request<{ user: PublicUser; token: string }>("/auth/login", { method: "POST", body: JSON.stringify(input) }),
  logout: () => request<{ message: string }>("/auth/logout", { method: "POST" }),
  forgotPassword: (phone: string) =>
    request<{ message: string; resetToken?: string }>("/auth/forgot-password", { method: "POST", body: JSON.stringify({ phone }) }),
  me: () => request<PublicUser>("/users/me"),
  updateMe: (patch: Partial<PublicUser> & { avatarPublicId?: string }) =>
    request<PublicUser>("/users/me", { method: "PATCH", body: JSON.stringify(patch) }),
  wsTicket: () => request<{ ticket: string; expiresAt: string }>("/auth/ws-ticket"),
  unread: () => request<{ notifications: number }>("/unread"),

  // vehicles
  vehicles: (params: Record<string, string | number | boolean | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    });
    return request<Vehicle[]>(`/vehicles${qs.size ? `?${qs}` : ""}`);
  },
  vehicle: (id: string) => request<VehicleDetail>(`/vehicles/${id}`),
  createVehicle: (input: unknown) => request<Vehicle>("/vehicles", { method: "POST", body: JSON.stringify(input) }),
  updateVehicle: (id: string, input: unknown) =>
    request<Vehicle>(`/vehicles/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  deleteVehicle: (id: string) => request<void>(`/vehicles/${id}`, { method: "DELETE" }),
  markSold: (id: string, sold: boolean) =>
    request<Vehicle>(`/vehicles/${id}/sold`, { method: "PATCH", body: JSON.stringify({ sold }) }),
  myVehicles: () => request<Vehicle[]>("/users/me/vehicles"),
  // favorites
  favorites: () => request<Vehicle[]>("/favorites"),
  addFavorite: (vehicleId: string) => request<{ favorite: boolean }>(`/favorites/${vehicleId}`, { method: "POST" }),
  removeFavorite: (vehicleId: string) => request<{ favorite: boolean }>(`/favorites/${vehicleId}`, { method: "DELETE" }),

  // not interested (hidden cars + the reason the buyer gave)
  dislikes: (page = 1, pageSize = 24) =>
    request<DislikedVehicle[]>(`/dislikes?page=${page}&pageSize=${pageSize}`),
  addDislike: (vehicleId: string, reason: string) =>
    request<{ disliked: boolean }>(`/dislikes/${vehicleId}`, { method: "POST", body: JSON.stringify({ reason }) }),
  removeDislike: (vehicleId: string) =>
    request<{ disliked: boolean }>(`/dislikes/${vehicleId}`, { method: "DELETE" }),

  // notifications
  notifications: (unreadOnly = false, page = 1) => {
    const qs = new URLSearchParams();
    if (unreadOnly) qs.set("unread", "true");
    if (page > 1) qs.set("page", String(page));
    return request<{ items: NotificationItem[]; unreadNotifications: number }>(
      `/notifications${qs.size ? `?${qs}` : ""}`,
    );
  },
  readNotification: (id: string) => request<{ read: boolean }>(`/notifications/${id}/read`, { method: "PATCH" }),
  readAllNotifications: () => request<{ updated: number }>("/notifications/read-all", { method: "PATCH" }),
  deleteNotification: (id: string) => request<{ deleted: boolean }>(`/notifications/${id}`, { method: "DELETE" }),
  unreadCount: () => request<{ notifications: number }>("/notifications/unread-count"),

  // notification preferences & saved searches
  notificationPreferences: () => request<NotificationPreferences>("/users/me/notification-preferences"),
  updateNotificationPreferences: (prefs: NotificationPreferences) =>
    request<NotificationPreferences>("/users/me/notification-preferences", { method: "PUT", body: JSON.stringify(prefs) }),
  savedSearches: () => request<SavedSearch[]>("/users/me/saved-searches"),
  createSavedSearch: (name: string, params: Record<string, string>) =>
    request<SavedSearch>("/users/me/saved-searches", { method: "POST", body: JSON.stringify({ name, params }) }),
  deleteSavedSearch: (id: string) => request<void>(`/users/me/saved-searches/${id}`, { method: "DELETE" }),

  // Any call or WhatsApp tap on the site, recorded for the admin tracker. A
  // beacon survives the navigation to the dialler or WhatsApp, so the tap is
  // not lost.
  trackContact: (channel: "call" | "whatsapp", path: string, vehicleId?: string) => {
    const body = JSON.stringify({ channel, path, vehicleId });
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      navigator.sendBeacon("/api/v1/contact-events", new Blob([body], { type: "application/json" }));
      return Promise.resolve({ data: { recorded: true } });
    }
    return request<{ recorded: boolean }>("/contact-events", { method: "POST", body });
  },
  contactEvents: (limit = 100) =>
    request<{ items: ContactEvent[]; stats: ContactStats }>(`/admin/contact-events?limit=${limit}`),

  // One "Install app" tap, counted for the admin's analytics page.
  trackInstall: (path: string) =>
    request<{ recorded: boolean }>("/contact-events", {
      method: "POST",
      body: JSON.stringify({ channel: "install", path }),
    }),

  // Admin storage diagnosis: which B2 variables are set, whether the signed
  // host resolves, how photos are served, and what one test write to the bucket
  // returns.
  b2Check: (origin?: string) =>
    request<B2StorageCheck>(`/admin/storage/b2${origin ? `?origin=${encodeURIComponent(origin)}` : ""}`),

  // Removes one photo this account uploaded (the storage check's probe photo).
  deleteUpload: (publicId: string) =>
    request<void>("/uploads", { method: "DELETE", body: JSON.stringify({ publicId }) }),

  // Reads a pasted advert into the Add-a-car fields (Gemini runs server-side).
  parseListing: (text: string) =>
    request<ListingDraft>("/admin/ai/listing", { method: "POST", body: JSON.stringify({ text }) }),

  // External video links. Buyers read them from /videos; only the URL is stored.
  videos: () => request<Video[]>("/videos"),
  adminVideos: () => request<Video[]>("/admin/videos"),
  addVideo: (url: string, title = "", playbackUrl = "") =>
    request<Video>("/admin/videos", { method: "POST", body: JSON.stringify({ url, title, playbackUrl }) }),
  deleteVideo: (id: string) => request<{ deleted: boolean }>(`/admin/videos/${id}`, { method: "DELETE" }),

  // announcements (public read, admin write)
  announcements: () => request<Announcement[]>("/announcements"),
  createAnnouncement: (text: string, imageUrl = "", imagePublicId = "") =>
    request<Announcement>("/admin/announcements", {
      method: "POST",
      body: JSON.stringify({ text, imageUrl, imagePublicId }),
    }),
  deleteAnnouncement: (id: string) =>
    request<{ deleted: boolean }>(`/admin/announcements/${id}`, { method: "DELETE" }),

  siteSettings: () => request<SiteSettings>("/site/settings"),
  updateSiteSettings: (settings: SiteSettings) =>
    request<SiteSettings>("/admin/site-settings", { method: "PUT", body: JSON.stringify(settings) }),

  adminDashboard: () => request<AdminDashboardStats>("/admin/dashboard"),
  adminVehicles: (pageSize = 12) => request<Vehicle[]>(`/admin/vehicles?pageSize=${pageSize}`),
  adminUsers: (q = "") => request<PublicUser[]>(`/admin/users?pageSize=20${q ? `&q=${encodeURIComponent(q)}` : ""}`),
  adminVerifyUser: (id: string, verified: boolean) =>
    request<PublicUser>(`/admin/users/${id}/verify`, { method: "PATCH", body: JSON.stringify({ verified }) }),
  adminCreateUser: (input: { name: string; phone: string; password: string; role: string }) =>
    request<PublicUser>("/admin/users", { method: "POST", body: JSON.stringify(input) }),

  // comments & reviews
  comments: (vehicleId: string, page = 1, pageSize = 10) =>
    request<CommentPage>(`/vehicles/${vehicleId}/comments?page=${page}&pageSize=${pageSize}`),
  addComment: (vehicleId: string, body: string) =>
    request<CommentItem>(`/vehicles/${vehicleId}/comments`, { method: "POST", body: JSON.stringify({ body }) }),
  updateComment: (id: string, body: string) =>
    request<CommentItem>(`/comments/${id}`, { method: "PUT", body: JSON.stringify({ body }) }),
  deleteComment: (id: string) =>
    request<{ deleted: number }>(`/comments/${id}`, { method: "DELETE" }),
  replyToComment: (id: string, body: string) =>
    request<CommentItem>(`/comments/${id}/replies`, { method: "POST", body: JSON.stringify({ body }) }),
  reportComment: (id: string, reason: string) =>
    request<{ reported: boolean }>(`/comments/${id}/report`, { method: "POST", body: JSON.stringify({ reason }) }),
  reportVehicle: (vehicleId: string, reason: string) =>
    request<{ reported: boolean }>(`/vehicles/${vehicleId}/report`, { method: "POST", body: JSON.stringify({ reason }) }),
  user: (id: string) => request<PublicUser>(`/users/${id}`),

  // admin moderation
  adminReports: (status = "open") =>
    request<ReportItem[]>(`/admin/reports?status=${status}&pageSize=24`),
  adminResolveReport: (id: string, status: "resolved" | "dismissed") =>
    request<{ status: string }>(`/admin/reports/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  adminSetVehicleStatus: (id: string, status: string) =>
    request<Vehicle>(`/admin/vehicles/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  reviews: (userId: string, page = 1, pageSize = 48) =>
    request<{ items: ReviewItem[]; summary: RatingSummary }>(`/users/${userId}/reviews?page=${page}&pageSize=${pageSize}`),
  addReview: (userId: string, rating: number, body: string) =>
    request<{ message: string }>(`/users/${userId}/reviews`, { method: "POST", body: JSON.stringify({ rating, body }) }),

  // analytics
  analytics: (days = 30) => request<AnalyticsOverview>(`/analytics/overview?days=${days}`),
  vehicleAnalytics: (id: string, days = 30) =>
    request<{ stats: AnalyticsOverview["stats"]; trend: AnalyticsOverview["trend"] }>(`/analytics/vehicles/${id}?days=${days}`),

  // uploads
  uploadSignature: (
    folder: "kigalicarstrader/vehicles" | "kigalicarstrader/avatars" | "kigalicarstrader/announcements",
    extension: string,
    size: number,
  ) =>
    request<UploadParams>(
      `/uploads/signature?folder=${encodeURIComponent(folder)}&ext=${encodeURIComponent(extension)}&size=${Math.round(size)}`,
      { method: "POST" },
    ),
};

const IMAGE_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

// Photos straight off a phone are often 3–8 MB, which crawls over mobile data.
// They are redrawn smaller in the browser before the upload signature is
// requested, so a listing saves quickly; the API still caps a photo at 10 MB.
const PHOTO_MAX_EDGE = 1600;
const PHOTO_JPEG_QUALITY = 0.82;
const PHOTO_RESIZE_OVER_BYTES = 400 * 1024;

/**
 * Shrinks a photo in the browser (longest edge 1600 px, JPEG) so it uploads
 * faster from a phone. Anything that is already small, animated or cannot be
 * decoded is returned untouched, and a result that is not smaller than the
 * original is discarded.
 */
export async function prepareImage(file: File, maxBytes = 10 * 1024 * 1024): Promise<File> {
  if (typeof document === "undefined" || !file.type.startsWith("image/")) return file;
  if (file.type === "image/gif" || file.size <= PHOTO_RESIZE_OVER_BYTES) return file;
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bitmap) return file;
  try {
    const scale = Math.min(1, PHOTO_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", PHOTO_JPEG_QUALITY),
    );
    if (!blob || blob.size >= file.size || blob.size > maxBytes) return file;
    const name = `${file.name.replace(/\.[^.]+$/, "") || "photo"}.jpg`;
    return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
  } finally {
    bitmap.close();
  }
}

/**
 * Uploads one image straight to B2 with the presigned PUT the API returned, so
 * the photo bytes (and the memory they need) never pass through the API.
 *
 * A bucket that has no CORS rule for this site refuses the browser's PUT, and
 * the browser deliberately hides the reason, so any failure here falls back to
 * the API relay: the same key, written by the API with its own credentials.
 * That keeps uploads working until the bucket rule exists.
 */
export async function uploadImage(file: File, params: UploadParams): Promise<{ url: string; publicId: string }> {
  if (file.size > params.maxBytes) {
    throw new ApiError(400, "file_too_large", `Each photo must be smaller than ${Math.round(params.maxBytes / (1024 * 1024))} MB`);
  }
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const contentType = IMAGE_TYPES[extension];
  if (!contentType || !params.allowedFormats.includes(extension)) {
    throw new ApiError(400, "invalid_type", `Only ${params.allowedFormats.join(", ").toUpperCase()} images are allowed`);
  }
  try {
    const direct = await fetch(params.uploadUrl, {
      method: params.method,
      headers: params.headers,
      body: file,
    });
    if (!direct.ok) throw new Error(`direct upload failed with ${direct.status}`);
    return { url: params.publicUrl || `/api/v1/media/${params.key}`, publicId: params.key };
  } catch {
    // No usable direct upload (usually a missing CORS rule): relay through the
    // API for the key the signature already named.
  }
  try {
    const { data } = await request<{ key: string; publicUrl: string }>(
      `/uploads?key=${encodeURIComponent(params.key)}`,
      { method: "POST", headers: { "Content-Type": contentType }, body: file },
    );
    return { url: data.publicUrl, publicId: data.key };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    // A bare fetch failure means the device is offline or the request was cut
    // off mid-upload; retrying is safe because a half-written object is never
    // linked to anything.
    throw new ApiError(0, "network", "The photo could not be uploaded. Check your connection and try again.");
  }
}

export function isOffline(err: unknown): boolean {
  return !(err instanceof ApiError) || err.status >= 500;
}
