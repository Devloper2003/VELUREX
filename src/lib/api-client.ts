"use client";

import { getStoredToken } from "@/lib/store";

/**
 * Shared client-side API helper — attaches the in-memory JWT (when present)
 * and unwraps errors. The HttpOnly session cookie rides along automatically
 * on same-origin fetches, so auth works even without a Bearer token.
 */
export async function api<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const res = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  let data: unknown = null;
  let json = false;
  try {
    data = await res.json();
    json = true;
  } catch {
    data = {};
  }
  if (!res.ok) {
    const serverMsg = (data as { error?: string })?.error;
    // Non-JSON failures (edge 5xx pages, network proxies, a stale cached shell
    // calling a route that no longer exists) get an actionable line instead of
    // a bare number like "Request failed (501)".
    const fallback = json
      ? `Request failed (${res.status})`
      : `Request failed (${res.status}${res.statusText ? ` ${res.statusText}` : ""}) — the server did not answer this request properly. Hard-refresh the app (Ctrl/Cmd + Shift + R) and try again; if it persists, note what you were doing and report it to support.`;
    const msg = serverMsg || fallback;
    const err = new Error(msg) as Error & { status?: number; body?: unknown };
    err.status = res.status;
    err.body = data; // full payload — e.g. { error, fieldErrors } for inline form errors
    throw err;
  }
  return data as T;
}

export function qs(params: Record<string, string | number | undefined | null>): string {
  const u = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") u.set(k, String(v));
  });
  const s = u.toString();
  return s ? `?${s}` : "";
}
