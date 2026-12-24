const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") ?? "";

const ACCESS_STORAGE_KEY = "pgpilot_access_token";
const REFRESH_STORAGE_KEY = "pgpilot_refresh_token";

let inMemoryAccessToken: string | null = sessionStorage.getItem(ACCESS_STORAGE_KEY);
let inMemoryRefreshToken: string | null = sessionStorage.getItem(REFRESH_STORAGE_KEY);
let refreshInFlight: Promise<boolean> | null = null;
let unauthorizedHandler: (() => void) | null = null;

export class ApiError extends Error {
  status: number;
  errorCode: string;

  constructor(message: string, status: number, errorCode = "API_ERROR") {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
  }
}

export function setAuthTokens(accessToken: string, refreshToken: string): void {
  inMemoryAccessToken = accessToken;
  inMemoryRefreshToken = refreshToken;
  sessionStorage.setItem(ACCESS_STORAGE_KEY, accessToken);
  sessionStorage.setItem(REFRESH_STORAGE_KEY, refreshToken);
}

export function clearAuthTokens(): void {
  inMemoryAccessToken = null;
  inMemoryRefreshToken = null;
  sessionStorage.removeItem(ACCESS_STORAGE_KEY);
  sessionStorage.removeItem(REFRESH_STORAGE_KEY);
}

export function hasStoredToken(): boolean {
  return Boolean(inMemoryAccessToken || inMemoryRefreshToken);
}

export function registerUnauthorizedHandler(handler: () => void): void {
  unauthorizedHandler = handler;
}

async function tryRefreshSession(): Promise<boolean> {
  if (!inMemoryRefreshToken) {
    return false;
  }
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    try {
      const resp = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: inMemoryRefreshToken }),
      });
      if (!resp.ok) {
        clearAuthTokens();
        return false;
      }
      const data = (await resp.json()) as {
        access_token: string;
        refresh_token: string;
      };
      setAuthTokens(data.access_token, data.refresh_token);
      return true;
    } catch {
      clearAuthTokens();
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  skipAuth?: boolean;
  retried?: boolean;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, skipAuth = false, retried = false } = options;
  const headers: Record<string, string> = {};

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (!skipAuth && inMemoryAccessToken) {
    headers["Authorization"] = `Bearer ${inMemoryAccessToken}`;
  }

  const resp = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (resp.status === 401 && !skipAuth && !retried && inMemoryRefreshToken) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return apiRequest<T>(path, { ...options, retried: true });
    }
    unauthorizedHandler?.();
  }

  if (!resp.ok) {
    let message = "Request failed";
    let code = `HTTP_${resp.status}`;
    try {
      const errBody = (await resp.json()) as {
        detail?: string;
        error_code?: string;
        errors?: { field: string; message: string }[];
      };
      if (errBody.errors && errBody.errors.length > 0) {
        message = `${errBody.errors[0].field}: ${errBody.errors[0].message}`;
      } else if (errBody.detail) {
        message = errBody.detail;
      }
      if (errBody.error_code) {
        code = errBody.error_code;
      }
    } catch {
      message = resp.statusText || message;
    }
    throw new ApiError(message, resp.status, code);
  }

  return (await resp.json()) as T;
}

export function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      search.set(k, String(v));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}
