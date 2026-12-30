import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { logPlatformAction } from "@/lib/platform";
import {
  clearPlatformGoogleClient,
  getPlatformGoogleClient,
  getPlatformRedirectUri,
  redirectUri,
  savePlatformGoogleClient,
} from "@/lib/google-bp";

/**
 * Platform-wide Google Business Profile OAuth client — software-owner only.
 *
 * The software owner saves ONE Google OAuth client here (Integrations →
 * Google Business Profile); every hotel tenant then connects with a plain
 * "Connect with Google" click against that client. Resolution order for any
 * property: its own per-tenant client (if saved) → this platform client →
 * GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET environment.
 *
 * Only the software_owner role may read/change these platform credentials
 * (stricter than requireOwner's integrations matrix — these secrets gate
 * every tenant's Google connection).
 */

function ownerOnly(auth: { session: { role: string } }): NextResponse | null {
  if (auth.session.role !== "software_owner") {
    return NextResponse.json(
      { error: "Only the Software Owner can manage the platform Google client" },
      { status: 403 }
    );
  }
  return null;
}

function maskClientId(clientId: string): string {
  if (clientId.length <= 12) return "••••••";
  return `${clientId.slice(0, 8)}…${clientId.slice(-6)}`;
}

/** GET — current platform client status (never returns the secret). */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ["software_owner"]);
  if ("error" in auth) return auth.error;
  const denied = ownerOnly(auth);
  if (denied) return denied;

  const platform = await getPlatformGoogleClient();
  const redirectUriSaved = await getPlatformRedirectUri();
  const envFallback = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

  return NextResponse.json({
    platformSaved: Boolean(platform),
    configured: Boolean(platform) || envFallback,
    source: platform ? "platform" : envFallback ? "env" : "none",
    clientIdPreview: platform ? maskClientId(platform.clientId) : null,
    redirectUri: redirectUri(req.nextUrl.origin, redirectUriSaved),
    redirectUriOverridden: Boolean(redirectUriSaved),
    envFallback,
  });
}

/** POST — save or clear the platform-wide client. */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["software_owner"]);
  if ("error" in auth) return auth.error;
  const denied = ownerOnly(auth);
  if (denied) return denied;
  const { sub, name: ownerName } = auth.session;

  const body = (await req.json().catch(() => null)) as
    | { action?: string; clientId?: string; clientSecret?: string; redirectUri?: string }
    | null;
  const action = body?.action ?? "save";

  if (action === "clear") {
    await clearPlatformGoogleClient();
    await logPlatformAction({
      actorId: sub,
      actorName: ownerName,
      action: "GOOGLE_PLATFORM_CLIENT_CLEARED",
      entity: "PlatformSetting",
      entityId: "google_oauth",
      details: "Platform-wide Google OAuth client removed — tenants fall back to the environment client (if any)",
    });
    return NextResponse.json({ ok: true, configured: Boolean(process.env.GOOGLE_CLIENT_ID) });
  }

  const clientId = String(body?.clientId ?? "").trim();
  const clientSecret = String(body?.clientSecret ?? "").trim();
  const redirectUriInput = typeof body?.redirectUri === "string" ? body.redirectUri.trim() : "";
  if (!clientId || !clientSecret) {
    return NextResponse.json({ error: "Both the Client ID and the Client Secret are required" }, { status: 400 });
  }

  await savePlatformGoogleClient(
    clientId,
    clientSecret,
    redirectUriInput === "" ? "" : redirectUriInput || undefined,
    sub
  );

  await logPlatformAction({
    actorId: sub,
    actorName: ownerName,
    action: "GOOGLE_PLATFORM_CLIENT_SAVED",
    entity: "PlatformSetting",
    entityId: "google_oauth",
    details: `Platform-wide Google OAuth client saved (${maskClientId(clientId)}) — every tenant can now connect with one click`,
  });

  const redirectUriSaved = await getPlatformRedirectUri();
  return NextResponse.json({
    ok: true,
    configured: true,
    source: "platform",
    clientIdPreview: maskClientId(clientId),
    redirectUri: redirectUri(req.nextUrl.origin, redirectUriSaved),
  });
}
