import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { emitRealtime } from "@/lib/realtime-server";
import { ensureAccessToken, parseProfile, publicProfile, readTokens, replyToReview, saveGoogleProfile, writeTokens } from "@/lib/google-bp";

/**
 * POST /api/settings/google/review — reply to (or delete the reply on) a
 * Google review, straight on the live listing. Body:
 *   { reviewName: "locations/<id>/reviews/<rid>", comment: "…" | null }
 * The reply is written to Google immediately and the result is pushed to every
 * open session of the property (realtime event "google:update").
 */
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin"]);
  if ("error" in auth) return auth.error;
  const { propertyId } = auth.session;

  const body = (await req.json().catch(() => null)) as { reviewName?: string; comment?: string | null } | null;
  const reviewName = String(body?.reviewName ?? "").trim();
  if (!/^locations\/[A-Za-z0-9_-]+\/reviews\/[A-Za-z0-9_-]+$/.test(reviewName)) {
    return NextResponse.json({ error: "Unknown review" }, { status: 400 });
  }
  const comment = body?.comment === null ? null : String(body?.comment ?? "").trim();
  if (comment !== null && (comment.length < 2 || comment.length > 4096)) {
    return NextResponse.json({ error: "Reply must be 2–4096 characters" }, { status: 400 });
  }

  const property = await db.property.findUnique({ where: { id: propertyId } });
  if (!property) return NextResponse.json({ error: "Property not found" }, { status: 404 });
  const profile = parseProfile(property.googleProfile);
  const tokens = readTokens(profile);
  if (!profile.connected || !tokens) {
    return NextResponse.json({ error: "Google Business Profile is not connected" }, { status: 400 });
  }
  // The review must belong to the property's own listing — never someone else's.
  if (profile.locationName && !reviewName.startsWith(`${profile.locationName}/`)) {
    return NextResponse.json({ error: "This review does not belong to your listing" }, { status: 400 });
  }

  try {
    const fresh = await ensureAccessToken(tokens, propertyId);
    const result = await replyToReview(fresh.accessToken, reviewName, comment);
    if (fresh.tokens.accessToken !== tokens.accessToken) {
      await saveGoogleProfile(propertyId, { ...profile, tokens: writeTokens(fresh.tokens) });
    }
    if (!result.ok) {
      if (result.reauth) await saveGoogleProfile(propertyId, { ...profile, needsReauth: true, lastError: result.message });
      return NextResponse.json({ error: result.message, needsReauth: result.reauth }, { status: result.status === 401 ? 409 : 502 });
    }
  } catch {
    return NextResponse.json({ error: "Google rejected the sign-in — please reconnect the profile" }, { status: 409 });
  }

  emitRealtime("global", "google:update", { propertyId, review: reviewName, reply: comment, profile: publicProfile(profile) });
  return NextResponse.json({ ok: true, reviewName, reply: comment });
}
