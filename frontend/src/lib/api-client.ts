import { humanDetail, isNetworkError, NETWORK_MESSAGE } from "@/lib/human-error";
import { matchCloudRoute } from "@/lib/cloud-routes";
// ============================================
// VenturePrep Centralized API Client
// All API calls MUST go through this module.
// ============================================

import type { ApiError } from "@/types/api";

import { pythonApiBase } from "@/lib/backend-config";
const API_BASE_URL = pythonApiBase;

/** The old Python API is closed: a path no route serves stops here, so the user's token never leaves for another host. */
function requireBase(baseUrl: string): void {
  if (!baseUrl) throw { detail: "This feature isn't available any more.", status_code: 410 } satisfies ApiError;
}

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

/**
 * Static hosts rewrite unknown paths to index.html, so a call to a Python-API
 * route that isn't deployed comes back as 200 + HTML. Report that clearly
 * instead of a cryptic "Unexpected token '<'" JSON parse error.
 */
async function parseJsonResponse<T>(response: Response): Promise<T> {
  const type = response.headers.get("content-type") || "";
  if (type.includes("text/html")) {
    throw { detail: "This feature isn't available yet — its server isn't connected.", status_code: 503 } satisfies ApiError;
  }
  return response.json() as Promise<T>;
}

/**
 * The app's one error shape. Edge Functions answer { error, code }; the browser
 * routes throw { detail, status_code }. Both become this, so pages can read
 * err.detail (the human message) and err.code (stable, for logic) everywhere.
 */
export function toApiError(err: unknown): ApiError & { code?: string; error: string } {
  const e = (err && typeof err === "object" ? err : {}) as Record<string, unknown>;
  const status = Number(e.status_code ?? e.status ?? 500) || 0;
  const detail = String(e.detail ?? e.error ?? e.message ?? "Something went wrong. Please try again.");
  const code = typeof e.code === "string" ? e.code : undefined;
  return { ...e, detail, error: detail, status_code: status, ...(code ? { code } : {}) };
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

  /** Every failure reaches pages in one shape: { detail, status_code, code?, error }. */
  private async request<T>(
    method: string,
    path: string,
    options?: { body?: unknown; params?: Record<string, string | number | undefined>; signal?: AbortSignal; timeoutMs?: number },
  ): Promise<T> {
    try {
      return await this.requestRaw<T>(method, path, options);
    } catch (err) {
      throw toApiError(err);
    }
  }

  private async requestRaw<T>(
    method: string,
    path: string,
    options?: {
      body?: unknown;
      params?: Record<string, string | number | undefined>;
      signal?: AbortSignal;
      timeoutMs?: number;
    }
  ): Promise<T> {
    // Single source of truth: a route served by Lovable Cloud is NEVER retried
    // against the old Python API. Falling back silently meant the same screen
    // could show data from two different databases (or an HTML page on hosts
    // with no /api proxy). Errors surface to the page instead.
    const cloud = matchCloudRoute(method, path, options?.params, options?.body);
    if (cloud) {
      try {
        return (await cloud()) as T;
      } catch (err: any) {
        if (err && typeof err === "object" && "status_code" in err) {
          throw { ...err, detail: humanDetail((err as ApiError).detail, Number((err as ApiError).status_code) || 500) };
        }
        console.error(`[cloud] ${method} ${path} failed`, err);
        if (isNetworkError(err)) throw { detail: NETWORK_MESSAGE, status_code: 0 };
        throw { detail: humanDetail(err?.message, 500), status_code: 500 };
      }
    }

    requireBase(this.baseUrl);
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
        throw { ...error, detail: humanDetail(error.detail, response.status), status_code: error.status_code ?? response.status };
      }

      if (response.status === 204) {
        return undefined as T;
      }

      return await parseJsonResponse<T>(response);
    } catch (err: any) {
      // Translate AbortError into a human-readable message instead of
      // the raw "signal is aborted" browser error.
      if (err?.name === "AbortError" || err?.message?.includes("signal")) {
        const timeoutSec = Math.round((options?.timeoutMs ?? DEFAULT_TIMEOUT_MS) / 1000);
        throw { detail: `This is taking too long (over ${timeoutSec} seconds). Check your connection and try again.`, status_code: 408 };
      }
      if (isNetworkError(err)) throw { detail: NETWORK_MESSAGE, status_code: 0 };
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
    requireBase(this.baseUrl);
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

  /**
   * Consume a Server-Sent Events endpoint. Uses fetch() + a manual stream
   * reader rather than the native EventSource API, which can't send custom
   * headers -- this keeps auth on the same Authorization-header pattern as
   * every other call here instead of putting the token in the URL.
   *
   * Resolves once the stream ends (server sent its one event and closed, or
   * hit its own timeout/error event). Throws on a network-level failure so
   * callers can fall back to polling.
   */
  async streamSSE(
    path: string,
    onEvent: (eventType: string, data: any) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    requireBase(this.baseUrl);
    const url = new URL(`${this.baseUrl}${path}`, window.location.origin);
    const headers: Record<string, string> = {};
    const token = this.getToken?.();
    if (token) headers["Authorization"] = `Bearer ${token}`;

    const response = await fetch(url.toString(), { method: "GET", headers, signal });
    if (!response.ok || !response.body) {
      throw { detail: `Stream failed with status ${response.status}`, status_code: response.status };
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // SSE frames are separated by a blank line; each frame has "event: x"
      // (optional, defaults to "message") and "data: <json>" lines.
      const frames = buffer.split("\n\n");
      buffer = frames.pop() || "";
      for (const frame of frames) {
        let eventType = "message";
        let dataLine: string | null = null;
        for (const line of frame.split("\n")) {
          if (line.startsWith("event: ")) eventType = line.slice(7);
          else if (line.startsWith("data: ")) dataLine = line.slice(6);
        }
        if (dataLine !== null) {
          try {
            onEvent(eventType, JSON.parse(dataLine));
          } catch {
            // malformed frame -- skip rather than crash the stream
          }
        }
      }
    }
  }

  /**
   * Subscribes to a POST-initiated SSE stream.
   * Useful for interactive chat/simulator streaming turns.
   */
  async postSSE(
    path: string,
    body: unknown,
    onChunk: (data: any) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    requireBase(this.baseUrl);
    const url = new URL(`${this.baseUrl}${path}`, window.location.origin);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = this.getToken?.();
    if (token) headers["Authorization"] = `Bearer ${token}`;

    const response = await fetch(url.toString(), {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal,
    });
    if (!response.ok || !response.body) {
      throw { detail: `POST SSE stream failed with status ${response.status}`, status_code: response.status };
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split("\n\n");
      buffer = frames.pop() || "";
      for (const frame of frames) {
        let dataLine: string | null = null;
        for (const line of frame.split("\n")) {
          if (line.startsWith("data: ")) dataLine = line.slice(6);
        }
        if (dataLine !== null) {
          try {
            onChunk(JSON.parse(dataLine));
          } catch {
            // malformed frame -- skip
          }
        }
      }
    }
  }

  async upload<T>(path: string, formData: FormData, timeoutMs = 30_000): Promise<T> {
    const cloud = matchCloudRoute("POST", path, undefined, formData);
    if (cloud) return (await cloud()) as T;
    requireBase(this.baseUrl);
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

      return await parseJsonResponse<T>(response);
    } finally {
      clearTimeout(timer);
    }
  }
}

export const apiClient = new ApiClient(API_BASE_URL);
export default apiClient;
