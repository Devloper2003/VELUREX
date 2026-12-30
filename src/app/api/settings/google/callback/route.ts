import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/business";
import { emitRealtime } from "@/lib/realtime-server";
import {
  exchangeCode,
  listAccounts,
  listLocations,
  publicProfile,
  readState,
  STATE_COOKIE_NAME,
  writeTokens,
} from "@/lib/google-bp";

/**
 * GET /api/settings/google/callback — Google redirects here after consent.
 *
 * Public by design (the proxy allow-list): the round-trip is bound to the
 * tenant by the ENCRYPTED state cookie set when the connection started —
 * it carries the property + staff id and the PKCE verifier, so a forged
 * or replayed callback cannot attach a Google account to another hotel.
 */
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookie = req.cookies.get(STATE_COOKIE_NAME)?.value ?? null;

  const target = new URL("/", url.origin);
  const fail = (reason: string) => NextResponse.redirect(new URL(`/?gbp=error&reason=${encodeURIComponent(reason)}`, url.origin));

  const checked = readState(cookie, state);
  if (!checked.ok) return fail(checked.reason);

  // One-shot: the state cookie is consumed whatever happens next.
  const consume = (res: NextResponse) => {
    res.cookies.delete(STATE_COOKIE_NAME);
    return res;
  };

  if (!code) {
    const denied = url.searchParams.get("error") === "access_denied";
    return consume(fail(denied ? "Google access was denied — the connection was not created" : "Google returned without an authorisation code"));
  }

  const { propertyId, sub, name: staffName, verifier } = checked;

  const exchange = await exchangeCode({ origin: url.origin, code, verifier, propertyId });
  if (!exchange.ok) return consume(fail(exchange.message));
  const { tokens, email } = exchange;

  // Read the listings this Google account can manage — live.
  const accounts = await listAccounts(tokens.accessToken);
  const locations: { name: string; title: string }[] = [];
  if (accounts.ok) {
    for (const acct of accounts.data) {
      const owned = await listLocations(tokens.accessToken, acct.id);
      if (owned.ok) for (const l of owned.data) locations.push({ name: l.name, title: l.title });
    }
  }

  const property = await db.property.findUnique({ where: { id: propertyId } });
  if (!property) return consume(fail("Property not found"));

  // Prefer the listing whose title matches the property, else the first one.
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const match =
    locations.find((l) => norm(l.title) && norm(l.title) === norm(property.name)) ||
    locations.find((l) => norm(l.title) && norm(property.name).slice(0, 12) && norm(l.title).includes(norm(property.name).slice(0, 12))) ||
    locations[0];

  const lastError = accounts.ok ? (match ? null : "No Business Profile listing found on this Google account — is the hotel verified on Google Business?") : accounts.message;
  const profile = {
    connected: Boolean(match),
    accountEmail: email ?? "",
    accountId: accounts.ok ? accounts.data[0]?.id : "",
    profileName: match?.title ?? property.name,
    locationName: match?.name,
    lastSyncedAt: new Date().toISOString(),
    rating: null,
    reviewCount: null,
    needsReauth: false,
    lastError,
    tokens: writeTokens(tokens),
  };

  await db.property.update({ where: { id: propertyId }, data: { googleProfile: JSON.stringify(profile) } });
  await logActivity({
    propertyId, staffId: sub, staffName,
    action: match ? "GOOGLE_CONNECT" : "GOOGLE_CONNECT_FAILED", entity: "Property", entityId: propertyId,
    details: match
      ? `Google Business Profile connected as ${profile.accountEmail || "Google user"} — ${profile.profileName}`
      : `Google sign-in succeeded but no listing was found (${lastError})`,
  });
  emitRealtime("global", "google:update", { propertyId, profile: publicProfile(profile) });

  if (match) {
    target.searchParams.set("gbp", "connected");
    target.searchParams.set("name", profile.profileName!);
  } else {
    target.searchParams.set("gbp", "error");
    target.searchParams.set("reason", lastError ?? "No listing found");
  }
  return consume(NextResponse.redirect(target));
}
