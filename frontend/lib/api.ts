import { getSessionToken } from "./session";
import type {
  AdminDashboardStats,
  AnalyticsOverview,
  CommentItem,
  ContactEvent,
  ContactStats,
  VercelAnalytics,
  VercelBuildLog,
  VercelDeployment,
  VercelDeploymentList,
  B2StorageCheck,
  VercelObservability,
  VercelOverview,
  VercelRuntimeLogs,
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

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: Meta;
  error?: { code: string; message: string; fields?: Record<string, string> };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<{ data: T; meta?: Meta }> {
  // The httpOnly cookie is the primary session. Some environments drop it
  // (embedded previews, strict privacy modes, a proxy that strips Set-Cookie),
  // so the token from the login response rides along as a fallback.
  const token = getSessionToken();
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });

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
  return { data: body.data, meta: body.meta };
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

  // Vercel monitoring (admin only). Every call is a live read of the Vercel
  // REST API through the Go backend; a manual refresh passes fresh=1.
  vercelOverview: (fresh = false) =>
    request<VercelOverview>(`/admin/vercel/overview${fresh ? "?fresh=1" : ""}`),
  vercelDeployments: (params: Record<string, string | number | undefined> = {}, fresh = false) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== "") qs.set(key, String(value));
    });
    if (fresh) qs.set("fresh", "1");
    return request<VercelDeploymentList>(`/admin/vercel/deployments${qs.size ? `?${qs}` : ""}`);
  },
  vercelDeployment: (id: string, fresh = false) =>
    request<VercelDeployment>(`/admin/vercel/deployments/${encodeURIComponent(id)}${fresh ? "?fresh=1" : ""}`),
  vercelBuildLogs: (id: string, fresh = false) =>
    request<VercelBuildLog>(`/admin/vercel/deployments/${encodeURIComponent(id)}/logs${fresh ? "?fresh=1" : ""}`),
  vercelRuntimeLogs: (deploymentId: string, fresh = false) =>
    request<VercelRuntimeLogs>(
      `/admin/vercel/runtime-logs?deploymentId=${encodeURIComponent(deploymentId)}${fresh ? "&fresh=1" : ""}`,
    ),
  vercelAnalytics: (days = 7, fresh = false) =>
    request<VercelAnalytics>(`/admin/vercel/analytics?days=${days}${fresh ? "&fresh=1" : ""}`),
  vercelObservability: (fresh = false) =>
    request<VercelObservability>(`/admin/vercel/observability${fresh ? "?fresh=1" : ""}`),

  // Admin storage diagnosis: which B2 variables are set, whether the signed
  // host resolves, and what one test write to the bucket returns.
  b2Check: () => request<B2StorageCheck>("/admin/storage/b2"),

  // Reads a pasted advert into the Add-a-car fields (Gemini runs server-side).
  parseListing: (text: string) =>
    request<ListingDraft>("/admin/ai/listing", { method: "POST", body: JSON.stringify({ text }) }),

  // External video links. Buyers read them from /videos; only the URL is stored.
  videos: () => request<Video[]>("/videos"),
  adminVideos: () => request<Video[]>("/admin/videos"),
  addVideo: (url: string, title = "", playbackUrl = "") =>
    request<Video>("/admin/videos", { method: "POST", body: JSON.stringify({ url, title, playbackUrl }) }),
  deleteVideo: (id: string) => request<{ deleted: boolean }>(`/admin/videos/${id}`, { method: "DELETE" }),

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
    folder: "kigalicarstrader/vehicles" | "kigalicarstrader/avatars",
    extension: string,
    size: number,
  ) =>
    request<UploadParams>(
      `/uploads/signature?folder=${encodeURIComponent(folder)}&ext=${encodeURIComponent(extension)}&size=${Math.round(size)}`,
      { method: "POST" },
    ),
};

/** Uploads one image straight to Backblaze B2 with the signed PUT URL. */
export async function uploadImage(file: File, params: UploadParams): Promise<{ url: string; publicId: string }> {
  if (file.size > params.maxBytes) {
    throw new ApiError(400, "file_too_large", `Each photo must be smaller than ${Math.round(params.maxBytes / (1024 * 1024))} MB`);
  }
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!params.allowedFormats.includes(extension)) {
    throw new ApiError(400, "invalid_type", `Only ${params.allowedFormats.join(", ").toUpperCase()} images are allowed`);
  }
  // Content-Type is part of the signature, so it must match exactly.
  let res: Response;
  try {
    res = await fetch(params.uploadUrl, {
      method: params.method,
      headers: params.headers,
      body: file,
    });
  } catch {
    // fetch rejects with no status at all when the browser blocks the
    // cross-origin PUT (missing CORS rule) or the network is down. That says
    // nothing about the API's storage keys, so name the real cause.
    throw new ApiError(
      0,
      "storage_unreachable",
      "The browser could not reach B2 storage. The bucket's CORS rule must allow PUT from this site, and the device must be online — then try again.",
    );
  }
  if (!res.ok) {
    const message =
      res.status === 401
        ? "B2 rejected the storage key (401). Check B2_KEY_ID and B2_APPLICATION_KEY on the API."
        : res.status === 403
          ? "B2 refused the upload (403). The signed link did not match the bucket, or the API's key lacks writeFiles; a CORS-blocked request never gets this far."
          : `B2 refused the upload (${res.status}). Try a smaller image or check the bucket's settings.`;
    throw new ApiError(res.status, "upload_failed", message);
  }
  return { url: params.publicUrl, publicId: params.key };
}

export function isOffline(err: unknown): boolean {
  return !(err instanceof ApiError) || err.status >= 500;
}
