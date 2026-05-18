// ============================================
// VenturePrep Centralized API Client
// All API calls MUST go through this module.
// ============================================

import type { ApiError } from "@/types/api";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api/v1";

// Default timeout for every API call (milliseconds).
// AI responses from the backend can take 15-25s on cold starts.
// 30s is a safe default; AI-heavy calls (simulation) override to 60-90s.
const DEFAULT_TIMEOUT_MS = 30_000;

/** Returns an AbortSignal that fires when ANY of the supplied signals abort. */
function anySignal(signals: AbortSignal[]): AbortSignal {
  const ctrl = new AbortController();
  for (const sig of signals) {
    if (sig.aborted) { ctrl.abort(); break; }
    sig.addEventListener("abort", () => ctrl.abort(), { once: true });
  }
  return ctrl.signal;
}

class ApiClient {
  private baseUrl: string;
  private getToken: (() => string | null) | null = null;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  setTokenProvider(provider: () => string | null) {
    this.getToken = provider;
  }

  private async request<T>(
    method: string,
    path: string,
    options?: {
      body?: unknown;
      params?: Record<string, string | number | undefined>;
      signal?: AbortSignal;
      timeoutMs?: number;
    }
  ): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`, window.location.origin);

    if (options?.params) {
      Object.entries(options.params).forEach(([key, value]) => {
        if (value !== undefined) {
          url.searchParams.set(key, String(value));
        }
      });
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    const token = this.getToken?.();
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    // Create a combined AbortSignal: caller's signal OR our own timeout,
    // whichever fires first.  This ensures every request has a hard deadline.
    const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(), timeoutMs);

    const signal = options?.signal
      ? anySignal([options.signal, timeoutController.signal])
      : timeoutController.signal;

    try {
      const response = await fetch(url.toString(), {
        method,
        headers,
        body: options?.body ? JSON.stringify(options.body) : undefined,
        signal,
      });

      if (!response.ok) {
        const error: ApiError = await response.json().catch(() => ({
          detail: `Request failed with status ${response.status}`,
          status_code: response.status,
        }));
        throw error;
      }

      if (response.status === 204) {
        return undefined as T;
      }

      return response.json();
    } catch (err: any) {
      // Translate AbortError into a human-readable message instead of
      // the raw "signal is aborted" browser error.
      if (err?.name === "AbortError" || err?.message?.includes("signal")) {
        const timeoutSec = Math.round((options?.timeoutMs ?? DEFAULT_TIMEOUT_MS) / 1000);
        throw { detail: `The server took too long to respond (>${timeoutSec}s). Please try again.`, status_code: 408 };
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async get<T>(path: string, params?: Record<string, string | number | undefined>, signal?: AbortSignal, timeoutMs?: number): Promise<T> {
    return this.request<T>("GET", path, { params, signal, timeoutMs });
  }

  /** Plain text / markdown (e.g. partner memo download). */
  async getText(path: string): Promise<string> {
    const url = new URL(`${this.baseUrl}${path}`, window.location.origin);
    const headers: Record<string, string> = {};
    const token = this.getToken?.();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const response = await fetch(url.toString(), { method: "GET", headers });
    if (!response.ok) {
      const error: ApiError = await response.json().catch(() => ({
        detail: `Request failed with status ${response.status}`,
        status_code: response.status,
      }));
      throw error;
    }
    return response.text();
  }

  async post<T>(path: string, body?: unknown, signal?: AbortSignal, timeoutMs?: number): Promise<T> {
    return this.request<T>("POST", path, { body, signal, timeoutMs });
  }

  async put<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>("PUT", path, { body });
  }

  async patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>("PATCH", path, { body });
  }

  async delete<T>(path: string): Promise<T> {
    return this.request<T>("DELETE", path);
  }

  async upload<T>(path: string, formData: FormData, timeoutMs = 30_000): Promise<T> {
    const headers: Record<string, string> = {};
    const token = this.getToken?.();
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    // Hard deadline — prevents the UI from hanging forever if the backend
    // is slow to accept the file (e.g. Celery broker connection stall).
    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(), timeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method: "POST",
        headers,
        body: formData,
        signal: timeoutController.signal,
      });

      if (!response.ok) {
        const error: ApiError = await response.json().catch(() => ({
          detail: `Upload failed with status ${response.status}`,
          status_code: response.status,
        }));
        throw error;
      }

      return response.json();
    } finally {
      clearTimeout(timer);
    }
  }
}

export const apiClient = new ApiClient(API_BASE_URL);
export default apiClient;
