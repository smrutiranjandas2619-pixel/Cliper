import type {
  AdminOverview,
  AspectRatio,
  AuthResponse,
  CheckoutOrderResponse,
  ClipFormat,
  ClipSegment,
  Currency,
  JobStatusResponse,
  OverlayPosition,
  OverlaySize,
  OverlayStyle,
  Plan,
  SubscriptionSummary,
  VideoInfoResponse,
} from "../types/clip";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "/api";
const TOKEN_KEY = "cliper_access_token";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getStoredToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") {
        message = body.detail;
      } else if (Array.isArray(body?.detail) && body.detail[0]?.msg) {
        message = body.detail[0].msg;
      }
    } catch {
      // ignore non-JSON body
    }
    throw new ApiError(message, res.status);
  }
  return res.json() as Promise<T>;
}

export function resolveMediaUrl(relativeOrAbs: string): string {
  const token = getStoredToken();
  let url = relativeOrAbs;
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    if (API_BASE.startsWith("http://") || API_BASE.startsWith("https://")) {
      const origin = API_BASE.replace(/\/api\/?$/, "");
      url = `${origin}${url}`;
    }
  }
  if (token && !url.includes("token=")) {
    url += (url.includes("?") ? "&" : "?") + `token=${encodeURIComponent(token)}`;
  }
  return url;
}

export async function fetchVideoInfo(url: string): Promise<VideoInfoResponse> {
  const res = await fetch(`${API_BASE}/info`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  return handleJson<VideoInfoResponse>(res);
}

export async function fetchPlans(): Promise<{ plans: Plan[] }> {
  const res = await fetch(`${API_BASE}/plans`);
  return handleJson<{ plans: Plan[] }>(res);
}

export async function fetchAuthConfig(): Promise<{ google_client_id: string }> {
  const res = await fetch(`${API_BASE}/auth/config`);
  return handleJson<{ google_client_id: string }>(res);
}

export async function signupWithEmail(payload: {
  email: string;
  password: string;
  name: string;
}): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });
  return handleJson<AuthResponse>(res);
}

export async function loginWithEmail(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });
  return handleJson<AuthResponse>(res);
}

export async function loginWithGoogle(payload: {
  id_token: string;
}): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });
  return handleJson<AuthResponse>(res);
}

export async function logoutAccount(): Promise<void> {
  await fetch(`${API_BASE}/auth/logout`, {
    method: "POST",
    credentials: "include",
    headers: authHeaders(),
  });
}

export async function fetchMe(): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/auth/me`, {
    credentials: "include",
    headers: authHeaders(),
  });
  return handleJson<AuthResponse>(res);
}

export async function createCheckoutOrder(payload: {
  plan_id: string;
  currency: Currency;
  gateway: "razorpay" | "stripe";
}): Promise<CheckoutOrderResponse> {
  const res = await fetch(`${API_BASE}/billing/checkout`, {
    method: "POST",
    credentials: "include",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  return handleJson<CheckoutOrderResponse>(res);
}

export async function simulatePaymentWebhook(
  order_id: string
): Promise<{ ok: boolean; subscription: SubscriptionSummary }> {
  const res = await fetch(`${API_BASE}/billing/webhook/simulate`, {
    method: "POST",
    credentials: "include",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ order_id }),
  });
  return handleJson<{ ok: boolean; subscription: SubscriptionSummary }>(res);
}

export interface CreateClipPayload {
  url: string;
  segments: Pick<ClipSegment, "label" | "start_seconds" | "end_seconds">[];
  audio_language: string;
  quality: string;
  format: ClipFormat;
  aspect_ratio: AspectRatio;
  overlay_text?: string | null;
  overlay_position?: OverlayPosition;
  overlay_style?: OverlayStyle;
  overlay_size?: OverlaySize;
  include_subtitles: boolean;
  subtitle_language?: string | null;
  confirmed_rights: boolean;
}

export async function createClipJob(payload: CreateClipPayload): Promise<JobStatusResponse> {
  const res = await fetch(`${API_BASE}/clip`, {
    method: "POST",
    credentials: "include",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  return handleJson<JobStatusResponse>(res);
}

export async function fetchJobStatus(jobId: string): Promise<JobStatusResponse> {
  const res = await fetch(`${API_BASE}/status/${encodeURIComponent(jobId)}`, {
    credentials: "include",
    headers: authHeaders(),
  });
  return handleJson<JobStatusResponse>(res);
}

export async function fetchUserHistory(): Promise<{
  history: {
    job_id: string;
    video_title: string;
    video_id: string;
    thumbnail: string;
    format: ClipFormat;
    quality: string;
    created_at: string;
    expires_at: string;
    results: JobStatusResponse["results"];
    zip_download_url?: string | null;
  }[];
}> {
  const res = await fetch(`${API_BASE}/history`, {
    credentials: "include",
    headers: authHeaders(),
  });
  return handleJson(res);
}

export async function fetchAdminOverview(): Promise<AdminOverview> {
  const res = await fetch(`${API_BASE}/admin/overview`, {
    credentials: "include",
    headers: authHeaders(),
  });
  return handleJson<AdminOverview>(res);
}

export async function updateAdminPlan(
  planId: string,
  payload: Partial<Pick<Plan, "name" | "duration_days" | "price_inr" | "price_usd" | "badge">> & {
    is_active?: boolean;
  }
): Promise<{ plan: Plan }> {
  const res = await fetch(`${API_BASE}/admin/plans/${encodeURIComponent(planId)}`, {
    method: "PUT",
    credentials: "include",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  return handleJson<{ plan: Plan }>(res);
}

export async function updateAdminSettings(payload: {
  daily_clip_limit: number;
  max_clip_duration_seconds: number;
}): Promise<{ fair_use: { daily_clip_limit: number; max_clip_duration_seconds: number } }> {
  const res = await fetch(`${API_BASE}/admin/settings`, {
    method: "PUT",
    credentials: "include",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}
