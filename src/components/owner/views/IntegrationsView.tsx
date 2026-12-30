"use client";

import { useCallback, useEffect, useState } from "react";
import { Network, CheckCircle2, AlertTriangle, Layers, RefreshCw, Loader2, Copy, Check, Trash2 } from "lucide-react";
import {
  useOwnerApi, relativeDays, StatusBadge, EmptyState, Loading, ErrorState, StatCard,
} from "@/components/owner/shared";

// ─── Types ───────────────────────────────────────────────────────────────────

interface ConnectionRow {
  id: string;
  channel: string;
  status: string;
  isActive: boolean;
  lastSyncedAt: string | null;
  updatedAt: string;
  property: { id: string; name: string; city: string; subscriptionStatus: string };
  failures7d: number;
}

interface QueueJob {
  id: string;
  action: string;
  status: string;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  property: string;
}

interface IntegrationsData {
  connections: ConnectionRow[];
  queue: QueueJob[];
  summary: { connected: number; error: number; total: number };
}

const CHANNEL_LABELS: Record<string, string> = {
  booking_com: "Booking.com",
  agoda: "Agoda",
  makemytrip: "MakeMyTrip",
  go_mmt: "Goibibo (MMT)",
  airbnb: "Airbnb",
  expedia: "Expedia",
  yatra: "Yatra",
  cleartrip: "Cleartrip",
  oyo: "OYO",
  fabhotels: "FabHotels",
  own_site: "Own site",
};

function channelLabel(ch: string): string {
  return CHANNEL_LABELS[ch] ?? ch.replace(/_/g, " ");
}

function connStatusBadge(status: string, isActive: boolean): { label: string; cls: string } {
  if (status === "connected" && isActive) return { label: "connected", cls: "border-ok/40 bg-ok/10 text-ok" };
  if (status === "error") return { label: "error", cls: "border-danger/40 bg-danger/10 text-danger" };
  return { label: status === "connected" ? "paused" : status, cls: "border-line-strong bg-plaster text-muted-ink" };
}

function ageHours(iso: string): string {
  const h = Math.round((Date.now() - new Date(iso).getTime()) / 3600000);
  if (h >= 48) return `${Math.round(h / 24)}d ago`;
  if (h <= 0) return "just now";
  return `${h}h ago`;
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong";
}

interface GooglePlatformStatus {
  platformSaved: boolean;
  configured: boolean;
  source: "platform" | "env" | "none";
  clientIdPreview: string | null;
  redirectUri: string;
  redirectUriOverridden: boolean;
  envFallback: boolean;
}

/** Platform-wide Google OAuth client — saved once, used by every tenant. */
function GooglePlatformCard() {
  const api = useOwnerApi();
  const [status, setStatus] = useState<GooglePlatformStatus | null>(null);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [redirectUriInput, setRedirectUriInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api<GooglePlatformStatus>("/api/owner/integrations/google");
      setStatus(d);
    } catch {
      /* card keeps its last state */
    }
  }, [api]);

  useEffect(() => { void load(); }, [load]);

  const save = async (action: "save" | "clear") => {
    setSaving(true);
    try {
      const res = await api<GooglePlatformStatus & { ok: boolean }>("/api/owner/integrations/google", {
        method: "POST",
        body: JSON.stringify(action === "clear"
          ? { action: "clear" }
          : { action: "save", clientId, clientSecret, redirectUri: redirectUriInput }),
      });
      setStatus(res);
      if (action === "clear") {
        setClientId(""); setClientSecret(""); setRedirectUriInput(""); setSavedOnce(false);
      } else {
        setClientSecret(""); setSavedOnce(true);
      }
    } catch (e) {
      alert(errText(e));
    } finally {
      setSaving(false);
    }
  };

  const configuredSource =
    status?.source === "platform" ? "Platform client (saved here)" :
    status?.source === "env" ? "Environment variables (GOOGLE_CLIENT_ID / SECRET)" : null;

  return (
    <div className="panel">
      <div className="panel-header">
        <p className="panel-title flex items-center gap-2">
          <GoogleG className="h-4 w-4 text-brass" /> Google Business Profile — platform connection
        </p>
        <span className={`badge ${status?.configured ? "border-ok/40 bg-ok/10 text-ok" : "border-warn/40 bg-warn/10 text-warn"}`}>
          {status ? (status.configured ? "configured" : "not configured") : "…"}
        </span>
      </div>

      <div className="px-4 py-3 space-y-3 text-sm">
        <p className="text-xs text-muted-ink">
          Save Velurex&apos;s own Google OAuth client once — then every hotel tenant simply taps
          <b className="text-ink"> Connect with Google</b> in their Settings and their Business Profile links
          to their account. No per-hotel setup. Hotels that saved their own client keep using it instead.
        </p>

        {configuredSource && (
          <p className="text-xs text-ink flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-ok" /> Active client: {configuredSource}
            {status?.clientIdPreview ? <span className="font-mono text-muted-ink">({status.clientIdPreview})</span> : null}
          </p>
        )}

        {/* Redirect URI — the one thing that must be registered in Google Cloud */}
        <div>
          <p className="field-label">Authorised redirect URI (register this in Google Cloud → Credentials)</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 min-w-0 truncate rounded border border-line bg-plaster px-2.5 py-2 text-[12px] font-mono text-ink">
              {status?.redirectUri ?? "…"}
            </code>
            <button
              type="button"
              className="btn-ghost h-8 px-2 shrink-0"
              onClick={() => {
                void navigator.clipboard?.writeText(status?.redirectUri ?? "").then(() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                });
              }}
              aria-label="Copy redirect URI"
            >
              {copied ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Save / replace the platform client */}
        <div className="grid sm:grid-cols-2 gap-2.5">
          <input
            className="field text-[12.5px]"
            placeholder="Client ID (…apps.googleusercontent.com)"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            autoComplete="off"
          />
          <input
            className="field text-[12.5px] font-mono"
            type="password"
            placeholder={status?.platformSaved ? "New Client Secret (saved — type to replace)" : "Client Secret"}
            value={clientSecret}
            onChange={(e) => setClientSecret(e.target.value)}
            autoComplete="off"
          />
          <input
            className="field text-[12.5px] sm:col-span-2"
            placeholder={`Redirect URI override — optional (default: ${status?.redirectUri ?? "origin-derived"})`}
            value={redirectUriInput}
            onChange={(e) => setRedirectUriInput(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-pine h-9"
            disabled={!clientId.trim() || !clientSecret.trim() || saving}
            onClick={() => void save("save")}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {status?.platformSaved ? "Replace client" : "Save client"}
          </button>
          {status?.platformSaved && (
            <button type="button" className="btn-ghost h-9 text-danger" disabled={saving} onClick={() => void save("clear")}>
              <Trash2 className="h-4 w-4" /> Remove
            </button>
          )}
          {savedOnce && !status?.platformSaved ? null : (
            savedOnce ? <span className="text-xs text-ok">Saved ✓ — every hotel can connect now</span> : null
          )}
          {status?.envFallback && !status.platformSaved && (
            <span className="text-xs text-muted-ink">Currently falling back to environment variables.</span>
          )}
        </div>
      </div>
    </div>
  );
}

function GoogleG({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.57 5.57 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.29a12 12 0 0 0 0 10.76l3.98-3.09Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42A11.97 11.97 0 0 0 12 0 11.99 11.99 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75Z" />
    </svg>
  );
}

// ─── View ────────────────────────────────────────────────────────────────────

export default function IntegrationsView() {
  const api = useOwnerApi();
  const [data, setData] = useState<IntegrationsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError("");
    setRefreshing(true);
    try {
      const res = await api<IntegrationsData>("/api/owner/integrations");
      setData(res);
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [api]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-4">
      {/* Platform-wide Google Business Profile client — saved once, every tenant connects */}
      <GooglePlatformCard />

      {/* KPI row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard
          label="Connected"
          value={data ? String(data.summary.connected) : "—"}
          sub="active channel connections"
          icon={CheckCircle2}
          tone="ok"
        />
        <StatCard
          label="Errors"
          value={data ? String(data.summary.error) : "—"}
          sub="connections in error state"
          icon={AlertTriangle}
          tone="danger"
          valueClass="text-danger"
        />
        <StatCard
          label="Total connections"
          value={data ? String(data.summary.total) : "—"}
          sub="across all businesses"
          icon={Layers}
          tone="brass"
        />
      </div>

      {/* Connections table */}
      <div className="panel">
        <div className="panel-header">
          <p className="panel-title flex items-center gap-2"><Network className="h-4 w-4 text-brass" /> Channel connections</p>
          <button className="btn-outline h-8" onClick={() => void load()} disabled={refreshing}>
            {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Refresh
          </button>
        </div>
        {loading ? (
          <Loading label="Loading connections…" />
        ) : error ? (
          <ErrorState message={error} onRetry={() => void load()} />
        ) : !data || data.connections.length === 0 ? (
          <EmptyState icon={Network} title="No channel connections" hint="Once tenants connect OTAs in their Channel Manager, they appear here." />
        ) : (
          <div className="overflow-x-auto scroll-slim">
            <table className="w-full min-w-[760px]">
              <thead>
                <tr>
                  <th className="th">Business</th>
                  <th className="th">Channel</th>
                  <th className="th">Status</th>
                  <th className="th">Last sync</th>
                  <th className="th">Failures 7d</th>
                  <th className="th">Updated</th>
                </tr>
              </thead>
              <tbody>
                {data.connections.map((c) => {
                  const badge = connStatusBadge(c.status, c.isActive);
                  return (
                    <tr key={c.id} className="hover:bg-plaster/50 transition">
                      <td className="td">
                        <span className="block font-medium text-pine">{c.property.name}</span>
                        <span className="text-xs text-muted-ink">{c.property.city}</span>
                      </td>
                      <td className="td">
                        <span className="badge border-pine/30 bg-pine/5 text-pine capitalize">{channelLabel(c.channel)}</span>
                      </td>
                      <td className="td"><span className={`badge capitalize ${badge.cls}`}>{badge.label}</span></td>
                      <td className="td text-muted-ink">{c.lastSyncedAt ? relativeDays(c.lastSyncedAt) : "never"}</td>
                      <td className="td">
                        <span className={c.failures7d > 0 ? "text-warn font-medium" : "text-muted-ink"}>{c.failures7d}</span>
                      </td>
                      <td className="td text-muted-ink">{relativeDays(c.updatedAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Sync queue */}
      <div className="panel">
        <div className="panel-header">
          <p className="panel-title flex items-center gap-2"><RefreshCw className="h-4 w-4 text-brass" /> Sync queue</p>
          <p className="text-xs text-muted-ink">{data ? `${data.queue.length} recent job${data.queue.length === 1 ? "" : "s"}` : "…"}</p>
        </div>
        {loading ? (
          <Loading label="Loading queue…" />
        ) : error ? null : !data || data.queue.length === 0 ? (
          <EmptyState icon={RefreshCw} title="Queue is empty" hint="No pending, processing or failed sync jobs right now." />
        ) : (
          <ul className="max-h-72 overflow-y-auto scroll-slim divide-y divide-line/70">
            {data.queue.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
                <span className="font-medium text-pine min-w-40">{j.property}</span>
                <span className="badge border-line-strong bg-plaster text-muted-ink">{j.action.replace(/_/g, " ")}</span>
                {j.status === "failed"
                  ? <span className="badge border-danger/40 bg-danger/10 text-danger">failed</span>
                  : <StatusBadge status={j.status === "processing" ? "in_progress" : j.status} />}
                <span className="text-xs text-muted-ink">{j.attempts} attempt{j.attempts === 1 ? "" : "s"}</span>
                <span className="text-xs text-muted-ink ml-auto">{ageHours(j.createdAt)}</span>
                {j.lastError && (
                  <span className="w-full text-xs text-danger truncate" title={j.lastError}>⚠ {j.lastError}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
