import { createHash, randomBytes } from "crypto";
import { db } from "@/lib/db";
import { encryptJSON, decryptJSON } from "@/lib/crypto";

/**
 * Google Business Profile integration — REAL, two-legged.
 *
 * Leg 1 (connect): Google OAuth 2.0 authorization-code flow with PKCE. The
 * hotel admin signs in with the Google account that manages the listing and
 * grants `business.manage`. Access + refresh tokens are encrypted at rest
 * (AES-256-GCM via src/lib/crypto.ts) inside Property.googleProfile and never
 * leave the server.
 * Leg 2 (live): every "sync" / "status" call reads the account's locations and
 * the location's reviews straight from the Google Business Profile APIs, so
 * the dashboard shows what Google shows right now.
 *
 * Credentials come from the FIRST of three sources, tenant config first:
 *   1. Per-tenant OAuth app — saved in Settings → Google Business Profile
 *      (Client ID + Secret), stored AES-256-GCM encrypted in
 *      Property.googleClientConfig. Lets every hotel connect its own listing
 *      under its own branding.
 *   2. PLATFORM-WIDE OAuth app — saved by the software owner in the platform
 *      console (Integrations → Google Business Profile), stored in
 *      PlatformSetting (secret encrypted). One configuration → every hotel
 *      tenant connects with a plain "Connect with Google" click.
 *   3. Platform environment: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
 *      (`wrangler secret put`) — the original bootstrap fallback.
 *   Redirect URI resolution mirrors that order (GOOGLE_BP_REDIRECT_URI env is
 *   still honoured; the dashboard value wins).
 */

/**
 * Google hosts. A loopback-only base (GOOGLE_DEV_BASE, must point at
 * 127.0.0.1/localhost/::1) lets the whole OAuth + Business Profile flow be
 * exercised against a local mock in CI and sandboxes. Google's real hosts are
 * never loopback, so a production Worker simply cannot be redirected anywhere
 * meaningful with it — and without the variable the real hosts are used.
 */
const rawDevBase = process.env.GOOGLE_DEV_BASE ?? "";
let DEV_BASE = "";
if (rawDevBase) {
  try {
    const u = new URL(rawDevBase);
    if (["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)) DEV_BASE = `${u.origin}`;
  } catch {
    DEV_BASE = "";
  }
}
const host = (prod: string) => {
  if (!DEV_BASE) return prod;
  const u = new URL(prod);
  return `${DEV_BASE}/${u.hostname.replaceAll(".", "-")}${u.pathname}`;
};

const AUTH_URL = host("https://accounts.google.com/o/oauth2/v2/auth");
const TOKEN_URL = host("https://oauth2.googleapis.com/token");
const REVOKE_URL = host("https://oauth2.googleapis.com/revoke");
const ACCOUNTS_URL = `${host("https://mybusinessaccountmanagement.googleapis.com/v1/accounts")}`;
const LOCATIONS_URL = host("https://mybusinessbusinessinformation.googleapis.com/v1");
const REVIEWS_URL = host("https://mybusiness.googleapis.com/v4");

export { REVOKE_URL };

export const GOOGLE_BP_SCOPES = "openid email https://www.googleapis.com/auth/business.manage";

const STATE_COOKIE = "vlx_gbp_state";
const STATE_TTL_MS = 10 * 60_000;

export type GoogleTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch ms
};

export type GoogleReview = {
  name: string;
  author: string;
  avatarUrl?: string;
  rating: number; // 1–5
  comment: string;
  createdAt: string;
  updatedAt: string;
  reply?: string | null;
};

export type GoogleProfile = {
  connected: boolean;
  accountEmail?: string;
  accountName?: string;
  /** Business title as shown on Google. */
  profileName?: string;
  /** "locations/<id>" — the listing this property is bound to. */
  locationName?: string;
  lastSyncedAt?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  /** Set when Google rejected our refresh token — the user must reconnect. */
  needsReauth?: boolean;
  /** Google account (accounts/<id>) that owns the listing. */
  accountId?: string;
  lastError?: string | null;
  /** Encrypted tokens — server-side only, stripped before any client payload. */
  tokens?: string;
};

export type GoogleLocation = { name: string; title: string; websiteUrl?: string; phone?: string };

type StoredState = { s: string; v: string; pid: string; sub: string; name: string; exp: number };

export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export interface GoogleClientCreds {
  clientId: string;
  clientSecret: string;
}

export const GOOGLE_SETUP_HINT =
  "Create an OAuth client at console.cloud.google.com (type: Web application), authorise this origin, add the redirect URI shown on the Google Business Profile card, then paste the Client ID and Secret into Settings → Google Business Profile.";

/**
 * Resolve the Google OAuth client for a tenant — its own saved credentials
 * first, then the platform-wide client (owner console), then the platform
 * environment. Null when none is configured.
 */
export async function resolveGoogleClient(propertyId: string): Promise<GoogleClientCreds | null> {
  try {
    const row = await db.property.findUnique({
      where: { id: propertyId },
      select: { googleClientConfig: true },
    });
    const cfg = decryptJSON<{ clientId?: string; clientSecret?: string }>(row?.googleClientConfig);
    if (cfg?.clientId && cfg?.clientSecret) return { clientId: cfg.clientId, clientSecret: cfg.clientSecret };
  } catch {
    // unreadable/damaged config — fall through to the platform client
  }
  const platform = await getPlatformGoogleClient();
  if (platform) return platform;
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    return { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET };
  }
  return null;
}

/** Save (or overwrite) the tenant's own OAuth client, encrypted at rest. */
export async function saveGoogleClientConfig(
  propertyId: string,
  clientId: string,
  clientSecret: string
): Promise<void> {
  const payload = encryptJSON({ clientId: clientId.trim(), clientSecret: clientSecret.trim() });
  await db.property.update({ where: { id: propertyId }, data: { googleClientConfig: payload } });
}

/** Tenant config set? (drives whether the Settings card shows the form) */
export async function hasTenantGoogleClient(propertyId: string): Promise<boolean> {
  try {
    const row = await db.property.findUnique({
      where: { id: propertyId },
      select: { googleClientConfig: true },
    });
    const cfg = decryptJSON<{ clientId?: string }>(row?.googleClientConfig);
    return Boolean(cfg?.clientId);
  } catch {
    return false;
  }
}

// ── Platform-wide OAuth client (software owner console → Integrations) ──────

const PLATFORM_KEY_CLIENT_ID = "google_oauth_client_id";
const PLATFORM_KEY_CLIENT_SECRET = "google_oauth_client_secret";
const PLATFORM_KEY_REDIRECT_URI = "google_bp_redirect_uri";

/** The redirect URI tenants/platform must register in their Google Cloud client. */
export function defaultRedirectUri(origin: string): string {
  return `${origin}/api/settings/google/callback`;
}

/** Save (or update) the PLATFORM-WIDE Google OAuth client from the owner console. */
export async function savePlatformGoogleClient(
  clientId: string,
  clientSecret: string,
  redirectUri: string | undefined,
  updatedBy: string
): Promise<void> {
  const { setPlatformSetting } = await import("@/lib/platform");
  await setPlatformSetting(PLATFORM_KEY_CLIENT_ID, clientId.trim(), { updatedBy });
  await setPlatformSetting(PLATFORM_KEY_CLIENT_SECRET, clientSecret.trim(), { encrypted: true, updatedBy });
  if (redirectUri !== undefined) {
    const uri = redirectUri.trim();
    if (uri) await setPlatformSetting(PLATFORM_KEY_REDIRECT_URI, uri, { updatedBy });
    else await clearPlatformGoogleRedirectUri();
  }
}

/** Remove the platform-wide client (falls back to environment variables). */
export async function clearPlatformGoogleClient(): Promise<void> {
  await db.platformSetting.deleteMany({
    where: { key: { in: [PLATFORM_KEY_CLIENT_ID, PLATFORM_KEY_CLIENT_SECRET] } },
  });
}

async function clearPlatformGoogleRedirectUri(): Promise<void> {
  await db.platformSetting.deleteMany({ where: { key: PLATFORM_KEY_REDIRECT_URI } });
}

/** Read the platform-wide client (decrypted secret). Null when not saved. */
export async function getPlatformGoogleClient(): Promise<GoogleClientCreds | null> {
  try {
    const { getPlatformSetting } = await import("@/lib/platform");
    const [clientId, clientSecret] = await Promise.all([
      getPlatformSetting(PLATFORM_KEY_CLIENT_ID),
      getPlatformSetting(PLATFORM_KEY_CLIENT_SECRET),
    ]);
    if (clientId && clientSecret) return { clientId, clientSecret };
  } catch {
    // platform settings unavailable — fall through
  }
  return null;
}

/** The platform-wide redirect URI override saved from the console (if any). */
export async function getPlatformRedirectUri(): Promise<string | null> {
  try {
    const { getPlatformSetting } = await import("@/lib/platform");
    return await getPlatformSetting(PLATFORM_KEY_REDIRECT_URI);
  } catch {
    return null;
  }
}

/** Which source will provide the OAuth client for this property? */
export type GoogleConfigSource = "tenant" | "platform" | "env" | "none";

export async function googleConfigSource(propertyId: string): Promise<GoogleConfigSource> {
  try {
    const row = await db.property.findUnique({
      where: { id: propertyId },
      select: { googleClientConfig: true },
    });
    const cfg = decryptJSON<{ clientId?: string; clientSecret?: string }>(row?.googleClientConfig);
    if (cfg?.clientId && cfg?.clientSecret) return "tenant";
  } catch {
    // ignore
  }
  if (await getPlatformGoogleClient()) return "platform";
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) return "env";
  return "none";
}

/** Decode the email out of an id_token (JWT) without trusting anything else. */
function idTokenEmail(idToken: string | undefined): string | undefined {
  if (!idToken) return undefined;
  try {
    const seg = idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(Buffer.from(seg, "base64").toString("utf8")) as { email?: string };
    return payload.email?.toLowerCase();
  } catch {
    return undefined;
  }
}

function b64url(buf: Buffer) {
  // Explicit base64url (no reliance on the "base64url" encoding name under nodejs_compat)
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function redirectUri(origin: string, platformOverride?: string | null): string {
  return platformOverride || process.env.GOOGLE_BP_REDIRECT_URI || `${origin}/api/settings/google/callback`;
}

export function stateCookieOptions(maxAge = STATE_TTL_MS / 1000) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/api/settings/google",
    maxAge,
  };
}

/**
 * Build the Google consent-screen URL + the one-time state cookie that binds
 * the round-trip to this tenant (and the PKCE verifier that binds it to this
 * request). `state` is never trusted on its own — the cookie is encrypted.
 */
export type StartOAuthResult =
  | { ok: true; url: string; state: string; cookie: string; cookieName: string; cookieOptions: ReturnType<typeof stateCookieOptions> }
  | { ok: false; message: string };

export async function startOAuth(input: {
  origin: string;
  propertyId: string;
  sub: string;
  name: string;
}): Promise<StartOAuthResult> {
  const creds = await resolveGoogleClient(input.propertyId);
  if (!creds) {
    return {
      ok: false,
      message: `Google sign-in is not configured yet. ${GOOGLE_SETUP_HINT}`,
    };
  }
  const state = b64url(randomBytes(24));
  const verifier = b64url(randomBytes(48));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const cookie = encryptJSON({
    s: state,
    v: verifier,
    pid: input.propertyId,
    sub: input.sub,
    name: input.name,
    exp: Date.now() + STATE_TTL_MS,
  } satisfies StoredState);

  const platformRedirect = await getPlatformRedirectUri();
  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", creds.clientId);
  url.searchParams.set("redirect_uri", redirectUri(input.origin, platformRedirect));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_BP_SCOPES);
  url.searchParams.set("access_type", "offline"); // ask for a refresh token
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);

  return { ok: true, url: url.toString(), state, cookie, cookieName: STATE_COOKIE, cookieOptions: stateCookieOptions() };
}

/** Validate callback parameters against the encrypted state cookie. */
export function readState(cookieValue: string | null, state: string | null):
  | { ok: true; sub: string; propertyId: string; name: string; verifier: string }
  | { ok: false; reason: string } {
  if (!cookieValue || !state) return { ok: false, reason: "Missing OAuth state — please start the connection again from Settings" };
  const st = decryptJSON<Partial<StoredState>>(cookieValue);
  if (!st.s || st.s !== state) return { ok: false, reason: "OAuth state mismatch — please start the connection again from Settings" };
  if (!st.exp || Date.now() > st.exp) return { ok: false, reason: "This connection attempt expired — please try again" };
  if (!st.v || !st.pid || !st.sub) return { ok: false, reason: "Invalid OAuth state — please try again" };
  return { ok: true, sub: st.sub, propertyId: st.pid, name: st.name ?? "", verifier: st.v };
}

export const STATE_COOKIE_NAME = STATE_COOKIE;

export type TokenResult =
  | { ok: true; tokens: GoogleTokens; email?: string }
  | { ok: false; status: number; message: string };

async function googleForm(url: string, body: Record<string, string>, timeoutMs = 12_000): Promise<TokenResult> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body).toString(),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return { ok: false, status: 0, message: "Could not reach Google — check the server's internet connection" };
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = (data.error as Record<string, string> | undefined) ?? {};
    return { ok: false, status: res.status, message: err.error_description || err.message || `Google OAuth responded with HTTP ${res.status}` };
  }
  return {
    ok: true,
    tokens: {
      accessToken: String(data.access_token ?? ""),
      refreshToken: String(data.refresh_token ?? ""),
      expiresAt: Date.now() + Number(data.expires_in ?? 3600) * 1000,
    },
    email: idTokenEmail(data.id_token as string | undefined),
  };
}

export async function exchangeCode(input: {
  origin: string;
  code: string;
  verifier: string;
  propertyId: string;
}): Promise<TokenResult> {
  const creds = await resolveGoogleClient(input.propertyId);
  if (!creds) return { ok: false, status: 501, message: `Google OAuth client is not configured. ${GOOGLE_SETUP_HINT}` };
  const platformRedirect = await getPlatformRedirectUri();
  return googleForm(TOKEN_URL, {
    code: input.code,
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    redirect_uri: redirectUri(input.origin, platformRedirect),
    grant_type: "authorization_code",
    code_verifier: input.verifier,
  });
}

async function refreshAccessToken(tokens: GoogleTokens, propertyId: string): Promise<GoogleTokens> {
  const creds = await resolveGoogleClient(propertyId);
  if (!creds) throw new Error(`Google OAuth client is not configured. ${GOOGLE_SETUP_HINT}`);
  if (!tokens.refreshToken) throw new Error("no-refresh-token");
  const out = await googleForm(TOKEN_URL, {
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    refresh_token: tokens.refreshToken,
    grant_type: "refresh_token",
  });
  if (!out.ok) {
    // invalid_grant = refresh token revoked / app in testing mode > 7 days → reconnect
    if (out.status === 400 || out.status === 401) throw new Error("reauth");
    throw new Error(out.message);
  }
  return { accessToken: out.tokens.accessToken, refreshToken: tokens.refreshToken, expiresAt: out.tokens.expiresAt };
}

/** Tokens are valid → returned as-is; expiring soon → refreshed; revoked → "reauth". */
export async function ensureAccessToken(
  tokens: GoogleTokens,
  propertyId: string
): Promise<{ tokens: GoogleTokens; accessToken: string }> {
  if (Date.now() < tokens.expiresAt - 60_000 && tokens.accessToken) {
    return { tokens, accessToken: tokens.accessToken };
  }
  const next = await refreshAccessToken(tokens, propertyId);
  return { tokens: next, accessToken: next.accessToken };
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string; reauth: boolean };

async function googleGet<T>(url: string, accessToken: string): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
  } catch {
    return { ok: false, status: 0, message: "Could not reach Google — check the server's internet connection", reauth: false };
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: { code?: number; message?: string; status?: string } };
  if (!res.ok) {
    const status = res.status;
    const msg = data?.error?.message || `Google responded with HTTP ${status}`;
    // 401 = token revoked/expired beyond refresh; 403 with "accessNotConfigured" = API not enabled on the GCP project
    const apiDisabled = /accessNotConfigured|has not been used|is not enabled|SERVICE_DISABLED/i.test(
      `${data?.error?.status ?? ""} ${msg}`,
    );
    return {
      ok: false,
      status,
      reauth: status === 401,
      message: apiDisabled
        ? "Google Business Profile APIs are not enabled for this OAuth project — enable 'Google Business Profile API', 'Business Information API' and 'Account Management API' in Google Cloud Console."
        : msg,
    };
  }
  return { ok: true, data };
}

/** Every account the signed-in Google user can act on. */
export async function listAccounts(accessToken: string): Promise<ApiResult<{ id: string; name: string; status: string }[]>> {
  const r = await googleGet<{ accounts?: { name?: string; accountName?: string; state?: { status?: string } }[] }>(ACCOUNTS_URL, accessToken);
  if (!r.ok) return r;
  return {
    ok: true,
    data: (r.data.accounts ?? []).map((a) => ({
      id: (a.name ?? "").replace(/^accounts\//, ""),
      name: a.accountName ?? a.name ?? "",
      status: a.state?.status ?? "",
    })),
  };
}

/** Locations under one account (direct list first, then accessible group locations). */
export async function listLocations(accessToken: string, accountId: string): Promise<ApiResult<GoogleLocation[]>> {
  const base = `${LOCATIONS_URL}/accounts/${encodeURIComponent(accountId)}`;
  const direct = await googleGet<{
    locations?: { name?: string; title?: string; websiteUrl?: string; phoneNumbers?: { primaryPhone?: string } }[];
  }>(`${base}/locations?readMask=name,title,websiteUrl,phoneNumbers&pageSize=100`, accessToken);
  if (!direct.ok) return direct;

  const mapLoc = (l: { name?: string; title?: string; websiteUrl?: string; phoneNumbers?: { primaryPhone?: string } }): GoogleLocation => ({
    name: l.name ?? "",
    title: l.title ?? "",
    websiteUrl: l.websiteUrl ?? "",
    phone: l.phoneNumbers?.primaryPhone ?? "",
  });
  const out = (direct.data.locations ?? []).map(mapLoc);

  if (out.length === 0) {
    // Locations shared via groups are listed under googleLocations, each as { location, access }.
    const shared = await googleGet<{ googleLocations?: { location?: Parameters<typeof mapLoc>[0] }[] }>(`${base}/googleLocations`, accessToken);
    if (shared.ok) for (const g of shared.data.googleLocations ?? []) if (g.location) out.push(mapLoc(g.location));
  }
  return { ok: true, data: out.filter((l) => l.name) };
}

export async function listReviews(accessToken: string, locationName: string) {
  return googleGet<{
    reviews?: {
      name?: string;
      reviewer?: { displayName?: string; profilePhotoUrl?: string; isAnonymous?: boolean };
      starRating?: string;
      comment?: string;
      createTime?: string;
      updateTime?: string;
      reviewReply?: { comment?: string } | null;
    }[];
    averageRating?: number;
    totalReviewCount?: number;
  }>(`${REVIEWS_URL}/${locationName}/reviews?pageSize=50&orderBy=updateTime%20desc`, accessToken);
}

export async function replyToReview(accessToken: string, reviewName: string, comment: string | null): Promise<ApiResult<unknown>> {
  let res: Response;
  try {
    res = await fetch(`${REVIEWS_URL}/${reviewName}/reply`, {
      method: comment === null ? "DELETE" : "PUT",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: comment === null ? undefined : JSON.stringify({ comment }),
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    return { ok: false, status: 0, message: "Could not reach Google — check the server's internet connection", reauth: false };
  }
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
  if (!res.ok) {
    return { ok: false, status: res.status, message: data?.error?.message || `Google responded with HTTP ${res.status}`, reauth: res.status === 401 };
  }
  return { ok: true, data: {} };
}

/** ── Persistence helpers (Property.googleProfile JSON) ─────────────────── */

export function parseProfile(raw: string | null | undefined): GoogleProfile {
  if (!raw) return { connected: false };
  try {
    const parsed = JSON.parse(raw) as Partial<GoogleProfile>;
    if (!parsed || typeof parsed !== "object") return { connected: false };
    // A profile that was "connected" before OAuth existed (email only, no tokens) is a stub.
    if (parsed.connected && !parsed.tokens && !parsed.locationName) return { connected: false };
    return { connected: false, ...parsed };
  } catch {
    return { connected: false };
  }
}

/** Client-safe profile — the encrypted token blob never leaves the server. */
export function publicProfile(p: GoogleProfile): Omit<GoogleProfile, "tokens"> {
  const { tokens: _tokens, ...rest } = p;
  return rest;
}

export function readTokens(p: GoogleProfile): GoogleTokens | null {
  if (!p.tokens) return null;
  const t = decryptJSON<Partial<GoogleTokens>>(p.tokens);
  if (!t?.accessToken && !t?.refreshToken) return null;
  return {
    accessToken: t.accessToken ?? "",
    refreshToken: t.refreshToken ?? "",
    expiresAt: t.expiresAt ?? 0,
  };
}

export function writeTokens(t: GoogleTokens): string {
  return encryptJSON(t);
}

export async function saveGoogleProfile(propertyId: string, profile: GoogleProfile) {
  const updated = await db.property.update({
    where: { id: propertyId },
    data: { googleProfile: JSON.stringify(profile) },
  });
  return parseProfile(updated.googleProfile);
}
