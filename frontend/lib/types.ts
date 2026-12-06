export type Condition = "new" | "used";
export type VehicleStatus = "active" | "sold" | "pending" | "hidden";

export interface VehicleImage {
  url: string;
  publicId?: string;
}

export interface Vehicle {
  id: string;
  sellerId: string;
  make: string;
  model: string;
  year: number;
  priceRwf: number;
  condition: Condition;
  fuel?: string;
  transmission?: string;
  mileageKm?: number;
  engine?: string;
  color?: string;
  bodyType?: string;
  description?: string;
  location?: string;
  images: VehicleImage[];
  status: VehicleStatus;
  featured?: boolean;
  isFavorite?: boolean;
  views?: number;
  favoritesCount?: number;
  commentsCount?: number;
  createdAt?: string;
  soldAt?: string;
}

export interface Video {
  id: string;
  title: string;
  url: string;
  playbackUrl?: string;
  platform: "youtube" | "tiktok" | "instagram" | "facebook" | "x" | "vimeo" | string;
  createdAt: string;
}

export interface DislikedVehicle {
  vehicle: Vehicle;
  reason: string;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  role: string;
  avatarUrl?: string;
  bio?: string;
  location?: string;
  verified: boolean;
  language?: string;
  currency?: string;
  joinedAt?: string;
}

export interface RatingSummary {
  average: number;
  count: number;
}

export interface VehicleDetail {
  vehicle: Vehicle;
  seller: PublicUser;
  rating: RatingSummary;
  isFavorite: boolean;
}

export interface Meta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface NotificationVehicle {
  id: string;
  make: string;
  model: string;
  year: number;
  priceRwf: number;
  image?: string;
  sellerName?: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body?: string;
  actorId?: string;
  vehicleId?: string;
  	commentId?: string;
  vehicle?: NotificationVehicle;
  data?: Record<string, unknown>;
  read: boolean;
  createdAt: string;
  readAt?: string;
}

export interface NotificationPreferences {
  newListings: boolean;
  comments: boolean;
  favorites: boolean;
  savedSearches: boolean;
  priceDrops: boolean;
  accountSecurity: boolean;
  push: boolean;
  email: boolean;
}

export interface SavedSearch {
  id: string;
  name: string;
  params: Record<string, string>;
  createdAt: string;
}

export interface CommentItem {
  id: string;
  vehicleId: string;
  userId: string;
  parentId?: string;
  body: string;
  isDeleted: boolean;
  createdAt: string;
  updatedAt?: string;
  author: { id: string; name: string; avatarUrl?: string; verified: boolean };
  replies?: CommentItem[];
}

export interface CommentPage {
  items: CommentItem[];
  count: number;
}

export interface ReportItem {
  id: string;
  targetType: "comment" | "vehicle" | string;
  targetId: string;
  reason: string;
  status: string;
  createdAt: string;
  reporterName?: string;
  comment?: CommentItem;
  vehicle?: Vehicle;
}

export interface ReviewItem {
  id: string;
  sellerId: string;
  rating: number;
  body?: string;
  createdAt: string;
  reviewer: { id: string; name: string; avatarUrl?: string; verified: boolean };
}

export interface AnalyticsStats {
  totalViews: number;
  vehicles: number;
  activeVehicles: number;
  carsSold: number;
  favorites: number;
  comments: number;
  contacts: number;
  successRate: number;
}

export interface TrendPoint {
  date: string;
  count: number;
}

export interface AnalyticsOverview {
  stats: AnalyticsStats;
  trend: TrendPoint[];
  topVehicle: {
    id: string;
    make: string;
    model: string;
    year: number;
    views: number;
    image: string;
    priceRwf: number;
  } | null;
}

export interface AdminDashboardStats {
  users: number;
  vehicles: number;
  activeVehicles: number;
  soldVehicles: number;
  favorites: number;
  reports: number;
  pendingVehicles: number;
}

// One signed B2 upload: the browser PUTs the file to uploadUrl and stores key.
export interface UploadParams {
  uploadUrl: string;
  method: "PUT";
  headers: Record<string, string>;
  key: string;
  publicUrl: string;
  maxBytes: number;
  allowedFormats: string[];
}

// Admin storage diagnosis. Variable values are never sent, only presence.
export interface B2Variable {
  name: string;
  set: boolean;
  hint?: string;
}

export interface B2HostCheck {
  name: string;
  resolves: boolean;
  addresses?: string[];
  error?: string;
}

export interface B2UploadCheck {
  attempted: boolean;
  ok: boolean;
  status?: number;
  detail?: string;
  cleanedUp?: boolean;
  millis?: number;
}

export interface B2StorageCheck {
  configured: boolean;
  endpoint?: string;
  variables: B2Variable[];
  host: B2HostCheck;
  upload: B2UploadCheck;
}

export interface ContactNumber {
  label: string;
  phone: string;
}

export interface SocialLinks {
  facebook: string;
  instagram: string;
  tiktok: string;
  x: string;
  telegram: string;
}

export interface VercelUnavailable {
  available: boolean;
  reason?: string;
}

export interface VercelDeployment {
  id: string;
  url: string;
  name: string;
  state: string;
  environment: string;
  branch?: string;
  commitSha?: string;
  commitMessage?: string;
  commitAuthor?: string;
  creator?: string;
  source?: string;
  createdAt: number;
  readyAt?: number;
}

export interface VercelOverview {
  project: string;
  projectId: string;
  framework?: string;
  window: number;
  hasMore: boolean;
  total: number;
  ready: number;
  failed: number;
  building: number;
  canceled: number;
  successRate: number;
  latest?: VercelDeployment;
  fetchedAt: string;
}

export interface VercelDeploymentList {
  items: VercelDeployment[];
  next?: number;
  hasMore: boolean;
  fetchedAt: string;
}

export interface VercelBuildLogEntry {
  type: string;
  created: number;
  text: string;
  level: "error" | "warning" | "info" | string;
}

export interface VercelBuildLog {
  deploymentId: string;
  entries: VercelBuildLogEntry[];
  errors: number;
  warnings: number;
  exitCode?: number;
  truncated: boolean;
  fetchedAt: string;
}

export interface VercelRuntimeLogEntry {
  level: string;
  message: string;
  source?: string;
  domain?: string;
  method?: string;
  path?: string;
  status?: number;
  timestamp: number;
}

export interface VercelRuntimeLogs extends VercelUnavailable {
  deploymentId: string;
  entries: VercelRuntimeLogEntry[];
  fetchedAt: string;
}

export interface VercelAnalyticsPoint {
  key: string;
  pageviews: number;
  visitors: number;
}

export interface VercelAnalytics extends VercelUnavailable {
  since: number;
  until: number;
  pageviews: number;
  visitors: number;
  daily: VercelAnalyticsPoint[];
  topPages: VercelAnalyticsPoint[];
  referrers: VercelAnalyticsPoint[];
  countries: VercelAnalyticsPoint[];
  devices: VercelAnalyticsPoint[];
  speedInsights: VercelUnavailable;
  fetchedAt: string;
}

export interface VercelObservability extends VercelUnavailable {
  scope: string;
  notes: string[];
  fetchedAt: string;
}

export interface ContactEvent {
  id: string;
  channel: "call" | "whatsapp";
  vehicleId?: string;
  path?: string;
  createdAt: string;
}

export interface ContactStats {
  total: number;
  calls: number;
  whatsapp: number;
  callsToday: number;
  whatsappToday: number;
}

export interface ListingDraft {
  make: string;
  model: string;
  year: number;
  condition: "new" | "used";
  fuel: string;
  transmission: string;
  mileageKm: number;
  priceRwf: number;
  location: string;
  description: string;
}

export interface SiteSettings {
  contacts: ContactNumber[];
  /** Number the chat buttons open; empty means the first contact number. */
  whatsapp?: string;
  socials: SocialLinks;
  /** Audio links the photo story picks one of, so the track varies. */
  storyMusic?: string[];
  updatedAt?: string;
}
