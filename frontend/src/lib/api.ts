const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

export interface AuthSession {
  access_token: string;
  user: {
    id: string;
    email: string;
    full_name: string;
    role: "owner" | "manager" | "store_keeper" | "cashier";
    branch_id?: string;
    must_change_password?: boolean;
  };
  tenant: {
    id: string;
    name: string;
    business_type: string;
    currency: string;
    plan_tier: string;
    subscription_status: string;
  };
}

export function getSession(): AuthSession | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("shoppulse_session");
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function setSession(session: AuthSession) {
  localStorage.setItem("shoppulse_session", JSON.stringify(session));
}

export function clearSession() {
  localStorage.removeItem("shoppulse_session");
  localStorage.removeItem("shoppulse_active_branch");
}

export function getActiveBranchId(): string {
  if (typeof window === "undefined") return "all";
  const saved = localStorage.getItem("shoppulse_active_branch");
  if (saved) return saved;
  const s = getSession();
  if (s?.user?.role === "owner") return "all";
  return s?.user?.branch_id || "all";
}

export function setActiveBranchId(branchId: string) {
  localStorage.setItem("shoppulse_active_branch", branchId);
}

export function getDefaultRouteForRole(role?: string): string {
  if (role === "cashier") return "/pos";
  if (role === "store_keeper") return "/inventory";
  return "/dashboard";
}

export function formatMoney(amount: number, currency = "ETB"): string {
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount || 0);
  if (currency === "USD") return `$${formatted}`;
  if (currency === "EUR") return `€${formatted}`;
  return `${currency} ${formatted}`;
}

function getCookie(name: string): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : "";
}

let refreshPromise: Promise<boolean> | null = null;

export async function tryRefreshSession(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const csrf = getCookie("sp_csrf");
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        },
      });
      if (!res.ok) return false;
      const data = await res.json();
      const s = getSession();
      if (s && data.access_token) {
        setSession({ ...s, access_token: data.access_token });
      }
      localStorage.removeItem("shoppulse_sync_needs_login");
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}, _retried = false): Promise<T> {
  const session = getSession();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> || {}),
  };
  if (session?.access_token) {
    headers["Authorization"] = `Bearer ${session.access_token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: "include",
    headers,
  });

  if (res.status === 401 && !_retried && !path.startsWith("/auth/login") && !path.startsWith("/auth/refresh")) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return apiFetch<T>(path, options, true);
    }
    if (typeof window !== "undefined") {
      // Preserve offline POS queue! Flag user to sign in to sync saved sales
      const queued = JSON.parse(localStorage.getItem("shoppulse_offline_sales") || "[]");
      if (queued.length > 0) {
        localStorage.setItem("shoppulse_sync_needs_login", "1");
      }
      clearSession();
      window.location.href = "/";
    }
  }

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      detail = err.detail || detail;
    } catch {}
    throw new Error(detail);
  }
  return res.json();
}
