import { clearSessionToken, getSessionToken } from "./session";
import type {
  AnalyticsOverview,
  ChatDirectoryUser,
  CommentItem,
  Conversation,
  Message,
  Meta,
  NotificationItem,
  NotificationPreferences,
  PublicUser,
  SavedSearch,
  RatingSummary,
  CommentPage,
  ReportItem,
  ReviewItem,
  UploadParams,
  Vehicle,
  VehicleDetail,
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

// Collection payloads are validated before they reach React state: an empty list
// is [] on the wire, and anything else (null from an older API, a malformed
// envelope) becomes [] instead of crashing a .map() during render.
function asList<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

// Failed attempts on these endpoints must not clear an existing session.
const AUTH_PATHS = ["/auth/login", "/auth/signup", "/auth/forgot-password", "/auth/reset-password"];

async function request<T>(path: string, init: RequestInit = {}): Promise<{ data: T; meta?: Meta }> {
  const token = AUTH_PATHS.some((prefix) => path.startsWith(prefix)) ? null : getSessionToken();

  const send = (authToken: string | null) =>
    fetch(`${BASE}${path}`, {
      ...init,
      credentials: "include",
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(init.headers ?? {}),
      },
      cache: "no-store",
    });

  let res = await send(token);

  // A stale stored token must not mask a valid cookie session, so retry once
  // without it before declaring the session expired.
  if (res.status === 401 && token) {
    res = await send(null);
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
    // Both the token and the cookie were rejected: drop stale client state so
    // the UI stops showing a signed-in account that the server no longer knows.
    if (res.status === 401 && token) clearSessionToken();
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
  login: (input: { phone: string; password: string }) =>
    request<{ user: PublicUser; token: string }>("/auth/login", { method: "POST", body: JSON.stringify(input) }),
  logout: () => request<{ message: string }>("/auth/logout", { method: "POST" }),
  forgotPassword: (phone: string) =>
    request<{ message: string; resetToken?: string }>("/auth/forgot-password", { method: "POST", body: JSON.stringify({ phone }) }),
  resetPassword: (token: string, password: string) =>
    request<{ message: string }>("/auth/reset-password", { method: "POST", body: JSON.stringify({ token, password }) }),
  me: () => request<PublicUser>("/users/me"),
  updateMe: (patch: Partial<PublicUser> & { avatarPublicId?: string }) =>
    request<PublicUser>("/users/me", { method: "PATCH", body: JSON.stringify(patch) }),
  wsTicket: () => request<{ ticket: string; expiresAt: string }>("/auth/ws-ticket"),
  unread: () => request<{ messages: number; notifications: number }>("/unread"),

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
  recordContact: (id: string, channel: "call" | "whatsapp") =>
    request<{ recorded: boolean }>(`/vehicles/${id}/contact`, { method: "POST", body: JSON.stringify({ channel }) }),

  // favorites
  favorites: () => request<Vehicle[]>("/favorites"),
  addFavorite: (vehicleId: string) => request<{ favorite: boolean }>(`/favorites/${vehicleId}`, { method: "POST" }),
  removeFavorite: (vehicleId: string) => request<{ favorite: boolean }>(`/favorites/${vehicleId}`, { method: "DELETE" }),

  // messaging
  conversations: () =>
    request<Conversation[]>("/conversations").then(({ data, meta }) => ({ data: asList(data), meta })),
  // Public people directory used by the Messages screen.
  chatUsers: (page = 1, pageSize = 24) =>
    request<ChatDirectoryUser[]>(`/chat/users?page=${page}&pageSize=${pageSize}`).then(({ data, meta }) => ({
      data: asList(data),
      meta,
    })),
  startConversation: (vehicleId: string) =>
    request<{ id: string }>("/conversations", { method: "POST", body: JSON.stringify({ vehicleId }) }),
  startDirectConversation: (userId: string) =>
    request<{ id: string }>("/conversations", { method: "POST", body: JSON.stringify({ userId }) }),
  messages: (conversationId: string) =>
    request<Message[]>(`/conversations/${conversationId}/messages`).then(({ data, meta }) => ({
      data: asList(data).map((m) => ({ ...m, readBy: asList(m.readBy) })),
      meta,
    })),
  sendMessage: (conversationId: string, body: string) =>
    request<Message>(`/conversations/${conversationId}/messages`, { method: "POST", body: JSON.stringify({ body }) }),
  readConversation: (conversationId: string) =>
    request<{ updated: number }>(`/conversations/${conversationId}/read`, { method: "PATCH" }),

  // notifications
  notifications: (page = 1, unreadOnly = false) => {
    const qs = new URLSearchParams({ page: String(page) });
    if (unreadOnly) qs.set("unread", "true");
    return request<{ items: NotificationItem[]; unreadMessages: number; unreadNotifications: number }>(
      `/notifications?${qs}`,
    );
  },
  readNotification: (id: string) => request<{ read: boolean }>(`/notifications/${id}/read`, { method: "PATCH" }),
  readAllNotifications: () => request<{ updated: number }>("/notifications/read-all", { method: "PATCH" }),
  deleteNotification: (id: string) => request<{ deleted: boolean }>(`/notifications/${id}`, { method: "DELETE" }),
  unreadCount: () => request<{ messages: number; notifications: number }>("/notifications/unread-count"),

  // notification preferences & saved searches
  notificationPreferences: () => request<NotificationPreferences>("/users/me/notification-preferences"),
  updateNotificationPreferences: (prefs: NotificationPreferences) =>
    request<NotificationPreferences>("/users/me/notification-preferences", { method: "PUT", body: JSON.stringify(prefs) }),
  savedSearches: () => request<SavedSearch[]>("/users/me/saved-searches"),
  createSavedSearch: (name: string, params: Record<string, string>) =>
    request<SavedSearch>("/users/me/saved-searches", { method: "POST", body: JSON.stringify({ name, params }) }),
  deleteSavedSearch: (id: string) => request<void>(`/users/me/saved-searches/${id}`, { method: "DELETE" }),

  adminDashboard: () => request<unknown>("/admin/dashboard"),
  adminVehicles: (status = "", pageSize = 12) => {
    const qs = new URLSearchParams({ pageSize: String(pageSize) });
    if (status) qs.set("status", status);
    return request<Vehicle[]>(`/admin/vehicles?${qs}`);
  },
  adminUsers: (q = "") => request<PublicUser[]>(`/admin/users?pageSize=20${q ? `&q=${encodeURIComponent(q)}` : ""}`),
  adminVerifyUser: (id: string, verified: boolean) =>
    request<PublicUser>(`/admin/users/${id}/verify`, { method: "PATCH", body: JSON.stringify({ verified }) }),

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
  uploadSignature: (folder: "kigalicarstrader/vehicles" | "kigalicarstrader/avatars") =>
    request<UploadParams>(`/uploads/signature?folder=${encodeURIComponent(folder)}`, { method: "POST" }),
};

/** Uploads one image straight to Cloudinary using the backend signature. */
export async function uploadImage(file: File, params: UploadParams): Promise<{ url: string; publicId: string }> {
  if (file.size > params.maxBytes) {
    throw new ApiError(400, "file_too_large", `Each photo must be smaller than ${Math.round(params.maxBytes / (1024 * 1024))} MB`);
  }
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!params.allowedFormats.includes(extension)) {
    throw new ApiError(400, "invalid_type", `Only ${params.allowedFormats.join(", ").toUpperCase()} images are allowed`);
  }
  const form = new FormData();
  form.set("file", file);
  form.set("api_key", params.apiKey);
  form.set("timestamp", String(params.timestamp));
  form.set("signature", params.signature);
  form.set("folder", params.folder);

  const res = await fetch(params.uploadUrl, { method: "POST", body: form });
  const body = (await res.json()) as { secure_url?: string; public_id?: string; error?: { message: string } };
  if (!res.ok || !body.secure_url || !body.public_id) {
    throw new ApiError(res.status, "upload_failed", body.error?.message ?? "Image upload failed");
  }
  return { url: body.secure_url, publicId: body.public_id };
}

export function isOffline(err: unknown): boolean {
  return !(err instanceof ApiError) || err.status >= 500;
}
