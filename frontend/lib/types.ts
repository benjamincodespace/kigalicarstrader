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

export interface ChatUser {
  id: string;
  name: string;
  avatarUrl?: string;
  verified: boolean;
}

export interface Conversation {
  id: string;
  otherUser: ChatUser;
  /** Missing for direct chats that were not started from a car listing. */
  vehicle?: {
    id: string;
    make: string;
    model: string;
    year: number;
    priceRwf: number;
    status: string;
    image: string;
  };
  lastMessage: string;
  lastMessageAt: string;
  unread: number;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  readBy: string[];
  createdAt: string;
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
  conversationId?: string;
  vehicle?: NotificationVehicle;
  data?: Record<string, unknown>;
  read: boolean;
  createdAt: string;
  readAt?: string;
}

export interface NotificationPreferences {
  newListings: boolean;
  messages: boolean;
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

export interface UploadParams {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  uploadUrl: string;
  maxBytes: number;
  allowedFormats: string[];
}
