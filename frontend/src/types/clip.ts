export type ClipFormat = "mp4" | "webm" | "mp3";
export type AspectRatio = "original" | "9:16" | "1:1" | "16:9";
export type OverlayPosition = "top" | "center" | "bottom";
export type OverlayStyle = "shadow" | "box" | "yellow";
export type OverlaySize = "sm" | "md" | "lg";
export type JobStage = "queued" | "fetching" | "trimming" | "encoding" | "completed" | "failed";
export type Currency = "INR" | "USD";

export interface AudioTrackOption {
  id: string;
  label: string;
  language: string;
  is_original: boolean;
  format_id?: string | null;
}

export interface QualityOption {
  label: string;
  height: number;
  has_60fps: boolean;
}

export interface SubtitleOption {
  code: string;
  label: string;
  is_auto: boolean;
}

export interface VideoInfoResponse {
  video_id: string;
  title: string;
  uploader: string;
  duration: number;
  thumbnail: string;
  webpage_url: string;
  platform?: string;
  embed_url?: string | null;
  is_live: boolean;
  audio_tracks: AudioTrackOption[];
  qualities: QualityOption[];
  formats: ClipFormat[];
  subtitles: SubtitleOption[];
}

export interface ClipSegment {
  id: string;
  label: string;
  start_seconds: number;
  end_seconds: number;
  selected?: boolean;
}

export interface ClipFileResult {
  index: number;
  label: string;
  filename: string;
  file_size_bytes: number;
  duration_seconds: number;
  download_url: string;
  preview_url: string;
  subtitle_url?: string | null;
}

export interface JobStatusResponse {
  job_id: string;
  status: JobStage;
  progress: number;
  message: string;
  video_title?: string | null;
  video_id?: string | null;
  format?: ClipFormat | null;
  quality?: string | null;
  aspect_ratio?: AspectRatio | null;
  created_at: string;
  expires_at: string;
  results: ClipFileResult[];
  zip_download_url?: string | null;
  error?: string | null;
}

export interface ClipHistoryEntry {
  jobId: string;
  videoTitle: string;
  videoId: string;
  thumbnail: string;
  format: ClipFormat;
  quality: string;
  createdAt: string;
  expiresAt: string;
  results: ClipFileResult[];
  zipDownloadUrl?: string | null;
}

export interface Plan {
  id: string;
  slug: string;
  name: string;
  duration_days: number;
  price_inr: number;
  price_usd: number;
  per_day_inr: number;
  per_day_usd: number;
  savings_percent: number;
  badge: string;
  sort_order: number;
  is_active: number | boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  auth_provider: "email" | "google";
  is_admin: boolean;
}

export interface SubscriptionSummary {
  has_active_plan: boolean;
  status: "none" | "active" | "expired";
  plan_id: string | null;
  plan_name: string | null;
  expires_at: string | null;
  days_remaining: number;
  clips_used_today: number;
  daily_clip_limit: number;
  max_clip_duration_seconds: number;
}

export interface AuthResponse {
  user: AuthUser;
  subscription: SubscriptionSummary;
  access_token?: string;
}

export interface CheckoutOrderResponse {
  order_id: string;
  gateway: "razorpay" | "stripe";
  gateway_order_id: string;
  mode: "live" | "sandbox";
  currency: Currency;
  amount: number;
  amount_minor: number;
  plan: Plan;
  razorpay_key_id?: string | null;
  checkout_url?: string | null;
}

export interface AdminOverview {
  plans: Plan[];
  fair_use: {
    daily_clip_limit: number;
    max_clip_duration_seconds: number;
  };
  stats: {
    total_users: number;
    paid_orders: number;
  };
  recent_subscriptions: {
    id: string;
    email: string;
    plan_name: string;
    amount_paid: number;
    currency: string;
    gateway: string;
    expires_at: string;
    created_at: string;
  }[];
}
