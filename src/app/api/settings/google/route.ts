import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { logActivity } from "@/lib/business";
import { emitRealtime } from "@/lib/realtime-server";
import {
  ensureAccessToken,
  getPlatformRedirectUri,
  redirectUri,
  resolveGoogleClient,
  saveGoogleClientConfig,
  GOOGLE_SETUP_HINT,
  listAccounts,
  listLocations,
  listReviews,
  REVOKE_URL,
  parseProfile,
  publicProfile,
  readTokens,
  saveGoogleProfile,
  startOAuth,
  writeTokens,
} from "@/lib/google-bp";
import type { GoogleLocation, GoogleProfile, GoogleReview } from "@/lib/google-bp";

/**
 * Google Business Profile — live connection endpoints (hotel_admin only).
 *
 *   GET  /api/settings/google                  → live status: profile + location
 *                                                reviews + rating as Google shows them now
 *   POST /api/settings/google { action: "connect" | "disconnect" | "sync" | "select-location" }
 *
 * "connect" returns a Google consent-screen URL (OAuth + PKCE). The browser is
 * sent there, Google returns to /api/settings/google/callback, and the listing
 * data is read live from Google on every sync/status call.
 *
 * Every successful sync/reply is pushed to all open sessions of this property
 * via the realtime bus (event "google:update"), so dashboards refresh live.
 */
export const dynamic = "force-dynamic";

async function redirectUriFor(req: NextRequest): Promise<string> {
  // Platform console override → GOOGLE_BP_REDIRECT_URI env → origin-derived.
  const platformRedirect = await getPlatformRedirectUri();
  return redirectUri(req.nextUrl.origin, platformRedirect);
}

type LiveSnapshot = {
  googleProfile: Omit<GoogleProfile, "tokens">;
  locations: GoogleLocation[];
  reviews: GoogleReview[];
  rating: number | null;
  reviewCount: number | null;
  configured: boolean;
};

function starToNumber(s: string | undefined): number {
  return ({ ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 } as Record<string, number>)[s ?? ""] ?? 0;
}

/**
 * Shared "read live from Google" step. Persists refreshed tokens + summary and
 * returns the snapshot. Never throws — errors come back as { lastError }.
 */
async function syncLive(propertyId: string): Promise<LiveSnapshot> {
  const property = await db.property.findUnique({ where: { id: propertyId } });
  if (!property) throw new Error("Property not found");
  const profile = parseProfile(property.googleProfile);
  const locations: GoogleLocation[] = [];
  let reviews: GoogleReview[] = [];
  let rating: number | null = null;
  let reviewCount: number | null = null;
  let next: GoogleProfile = { ...profile, lastError: null, needsReauth: false };

  if (!profile.connected || !readTokens(profile)) {
    return { googleProfile: publicProfile({ ...profile, connected: false, needsReauth: false }), locations, reviews, rating, reviewCount, configured: Boolean(await resolveGoogleClient(propertyId)) };
  }

  try {
    const tokens = readTokens(profile)!;
    const { tokens: fresh, accessToken } = await ensureAccessToken(tokens, propertyId);
    next.tokens = writeTokens(fresh);

    // Which account owns this listing? locations/<id> is enough for reviews, but
    // re-listing locations needs the account; we keep it on the profile.
    const accounts = await listAccounts(accessToken);
    if (!accounts.ok) throw Object.assign(new Error(accounts.message), { reauth: accounts.reauth });

    if (profile.accountId) {
      const owned = await listLocations(accessToken, profile.accountId);
      if (owned.ok) locations.push(...owned.data);
    }
    if (locations.length === 0) {
      for (const acct of accounts.data) {
        const owned = await listLocations(accessToken, acct.id);
        if (owned.ok) locations.push(...owned.data);
      }
    }
    const unique = new Map<string, GoogleLocation>();
    for (const l of locations) unique.set(l.name, l);
    locations.length = 0;
    locations.push(...unique.values());

    const locationName =
      profile.locationName && (locations.length === 0 || locations.some((l) => l.name === profile.locationName))
        ? profile.locationName
        : locations[0]?.name;
    if (!locationName) throw new Error("No Business Profile listing was found on this Google account — is the hotel verified on Google Business?");

    const rev = await listReviews(accessToken, locationName);
    if (!rev.ok) throw Object.assign(new Error(rev.message), { reauth: rev.reauth });

    reviews = (rev.data.reviews ?? []).map((r) => ({
      name: r.name ?? "",
      author: r.reviewer?.displayName || (r.reviewer?.isAnonymous ? "Anonymous" : "A Google user"),
      avatarUrl: r.reviewer?.profilePhotoUrl,
      rating: starToNumber(r.starRating),
      comment: r.comment ?? "",
      createdAt: r.createTime ?? "",
      updatedAt: r.updateTime ?? r.createTime ?? "",
      reply: r.reviewReply?.comment ?? null,
    }));
    rating = typeof rev.data.averageRating === "number" ? Math.round(rev.data.averageRating * 10) / 10 : null;
    reviewCount = typeof rev.data.totalReviewCount === "number" ? rev.data.totalReviewCount : reviews.length;

    next = {
      ...next,
      connected: true,
      needsReauth: false,
      locationName,
      profileName: locations.find((l) => l.name === locationName)?.title ?? profile.profileName,
      rating,
      reviewCount,
      lastSyncedAt: new Date().toISOString(),
      lastError: null,
    };
    const owner = accounts.data[0];
    if (owner) next.accountId = owner.id;
  } catch (e) {
    const err = e as Error & { reauth?: boolean };
    next = { ...next, lastError: err.message, needsReauth: Boolean(err.reauth) };
    if (err.reauth) next.needsReauth = true;
  }

  const saved = await saveGoogleProfile(propertyId, next);
  return { googleProfile: publicProfile(saved), locations, reviews, rating, reviewCount, configured: Boolean(await resolveGoogleClient(propertyId)) };
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin"]);
  if ("error" in auth) return auth.error;
  try {
    const snap = await syncLive(auth.session.propertyId);
    return NextResponse.json(snap);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not read Google Business Profile" }, { status: 502 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin"]);
  if ("error" in auth) return auth.error;
  const { propertyId, sub, name: staffName } = auth.session;

  const property = await db.property.findUnique({ where: { id: propertyId } });
  if (!property) return NextResponse.json({ error: "Property not found" }, { status: 404 });

  const body = (await req.json().catch(() => null)) as
    | { action?: string; locationName?: string; clientId?: string; clientSecret?: string }
    | null;
  const action = body?.action;

  // Save this hotel's own Google OAuth client (encrypted at rest). Once saved,
  // the connect flow uses it instead of the platform environment variables.
  if (action === "save-client") {
    const clientId = String(body?.clientId ?? "").trim();
    const clientSecret = String(body?.clientSecret ?? "").trim();
    if (!clientId || !clientSecret) {
      return NextResponse.json({ error: "Both the Client ID and the Client Secret are required" }, { status: 400 });
    }
    await saveGoogleClientConfig(propertyId, clientId, clientSecret);
    await logActivity({
      propertyId, staffId: sub, staffName,
      action: "GOOGLE_CLIENT_SAVED", entity: "Property", entityId: propertyId,
      details: `Google OAuth client saved (${clientId.slice(0, 12)}…) — connect flow now uses this hotel's own app`,
    });
    return NextResponse.json({ ok: true, configured: true, redirectUri: await redirectUriFor(req) });
  }

  if (!action || !["connect", "disconnect", "sync", "select-location"].includes(action)) {
    return NextResponse.json({ error: "action must be connect | save-client | disconnect | sync | select-location" }, { status: 400 });
  }

  const current = parseProfile(property.googleProfile);

  if (action === "connect") {
    const started = await startOAuth({ origin: req.nextUrl.origin, propertyId, sub, name: staffName });
    if (!started.ok) {
      // Not an error the hotel can fix blindly — a clear setup message, no 4xx/5xx noise.
      return NextResponse.json({ configured: false, message: started.message, setupHint: GOOGLE_SETUP_HINT, redirectUri: redirectUriFor(req) });
    }
    const res = NextResponse.json({ configured: true, authUrl: started.url });
    res.cookies.set(started.cookieName, started.cookie, started.cookieOptions);
    return res;
  }

  if (action === "disconnect") {
    const fresh = await readFresh(current, propertyId);
    if (fresh) {
      // Best-effort revoke so the stored grant no longer works on Google's side.
      await fetch(REVOKE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: fresh.refreshToken || fresh.accessToken }).toString(),
        signal: AbortSignal.timeout(8000),
      }).catch(() => undefined);
    }
    const next: GoogleProfile = { connected: false };
    await db.property.update({ where: { id: propertyId }, data: { googleProfile: JSON.stringify(next) } });
    await logActivity({
      propertyId, staffId: sub, staffName,
      action: "GOOGLE_DISCONNECT", entity: "Property", entityId: propertyId,
      details: "Google Business Profile disconnected",
    });
    emitRealtime("global", "google:update", { propertyId, profile: next, reviews: [] });
    return NextResponse.json({ googleProfile: next, reviews: [], locations: [], configured: Boolean(await resolveGoogleClient(propertyId)) });
  }

  if (action === "select-location") {
    const locationName = String(body?.locationName ?? "").trim();
    if (!/^locations\/[A-Za-z0-9_-]+$/.test(locationName)) {
      return NextResponse.json({ error: "Unknown location" }, { status: 400 });
    }
    await saveGoogleProfile(propertyId, { ...current, locationName });
    const snap = await syncLive(propertyId);
    await logActivity({
      propertyId, staffId: sub, staffName,
      action: "GOOGLE_SELECT", entity: "Property", entityId: propertyId,
      details: `Google Business Profile linked to ${snap.googleProfile.profileName ?? locationName}`,
    });
    emitRealtime("global", "google:update", { propertyId, ...snap });
    return NextResponse.json(snap);
  }

  // sync
  if (!current.connected) {
    return NextResponse.json({ error: "Google Business Profile is not connected", configured: Boolean(await resolveGoogleClient(propertyId)) });
  }
  const snap = await syncLive(propertyId);
  if (snap.googleProfile.connected && !snap.googleProfile.lastError) {
    await logActivity({
      propertyId, staffId: sub, staffName,
      action: "GOOGLE_SYNC", entity: "Property", entityId: propertyId,
      details: `Google Business Profile synced — ${snap.googleProfile.profileName ?? property.name}: ${snap.reviewCount ?? 0} reviews, rating ${snap.rating ?? "—"}`,
    });
  }
  emitRealtime("global", "google:update", { propertyId, ...snap });
  return NextResponse.json(snap);
}

async function readFresh(p: GoogleProfile, propertyId: string) {
  const tokens = readTokens(p);
  if (!tokens) return null;
  try {
    return (await ensureAccessToken(tokens, propertyId)).tokens;
  } catch {
    return tokens;
  }
}
