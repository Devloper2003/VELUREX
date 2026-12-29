import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { logActivity } from "@/lib/business";
import { encryptJSON, maskSecret, decryptJSON } from "@/lib/crypto";
import { randomBytes } from "crypto";

/**
 * Per-tenant WhatsApp Cloud API self-service connection.
 *   GET  /api/whatsapp/config  → masked config + webhook URL + effective provider
 *   PUT  /api/whatsapp/config  → hotel_admin saves credentials (token encrypted at
 *                                rest, NEVER returned in full — only a masked hint)
 *   POST /api/whatsapp/config  → { action: "verify" } live-verifies against Meta
 *                                and flips the connection to connected/error —
 *                                this is the step that actually turns the
 *                                connection ON (saving alone never does).
 */

function webhookUrlFrom(req: NextRequest): string {
  const proto = req.headers.get("x-forwarded-proto") ?? "https";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost:3000";
  return `${proto}://${host}/api/whatsapp/webhook`;
}

function genVerifyToken(): string {
  return `vx_${randomBytes(12).toString("hex")}`;
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { propertyId } = auth.session;

  const cfg = await db.whatsAppConfig.findUnique({ where: { propertyId } });
  let tokenHint = "";
  if (cfg?.accessTokenEnc) {
    const secret = decryptJSON<{ token?: string }>(cfg.accessTokenEnc);
    tokenHint = maskSecret(secret.token ?? "");
  }

  const envSet = Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID);
  const provider = cfg?.status === "connected" ? "tenant" : envSet ? "platform" : "mock";

  return NextResponse.json({
    config: {
      displayPhone: cfg?.displayPhone ?? "",
      phoneNumberId: cfg?.phoneNumberId ?? "",
      wabaId: cfg?.wabaId ?? "",
      hasToken: Boolean(cfg?.accessTokenEnc),
      tokenHint,
      verifyToken: cfg?.verifyToken ?? "",
      status: cfg?.status ?? "disconnected",
      lastError: cfg?.lastError ?? "",
      lastCheckedAt: cfg?.lastCheckedAt ?? null,
      connectedAt: cfg?.connectedAt ?? null,
    },
    provider,
    webhookUrl: webhookUrlFrom(req),
  });
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin"]);
  if ("error" in auth) return auth.error;
  const { propertyId, sub, name: staffName } = auth.session;

  const body = await req.json().catch(() => ({}));
  const displayPhone = String(body.displayPhone ?? "").trim();
  const phoneNumberId = String(body.phoneNumberId ?? "").trim();
  const wabaId = String(body.wabaId ?? "").trim();
  const accessToken = String(body.accessToken ?? "").trim(); // blank = keep saved token
  const verifyToken = String(body.verifyToken ?? "").trim();

  const existing = await db.whatsAppConfig.findUnique({ where: { propertyId } });

  // Any credential change resets the connection state until "Test connection" passes.
  const payload: Record<string, unknown> = {
    displayPhone,
    phoneNumberId,
    wabaId,
    verifyToken: verifyToken || existing?.verifyToken || genVerifyToken(),
    status: "disconnected",
    lastError: "",
  };
  if (accessToken) payload.accessTokenEnc = encryptJSON({ token: accessToken });

  const cfg = await db.whatsAppConfig.upsert({
    where: { propertyId },
    update: payload,
    create: { propertyId, ...(payload as { displayPhone: string; phoneNumberId: string; wabaId: string; verifyToken: string; status: string; lastError: string }) },
  });

  await logActivity({
    propertyId,
    staffId: sub,
    staffName,
    action: "WHATSAPP_CONFIG_SAVED",
    entity: "whatsapp_config",
    entityId: cfg.id,
    details: `WhatsApp Cloud API credentials saved (phone number ID ${phoneNumberId || "—"})`,
  });

  return NextResponse.json({ ok: true, id: cfg.id, verifyToken: cfg.verifyToken });
}

/** Live check against Meta Graph API — verifies the token can see the phone number. */
async function verifyWithMeta(phoneNumberId: string, token: string): Promise<{ ok: boolean; message: string; isTestNumber?: boolean }> {
  const redact = (msg: string) => (token ? msg.split(token).join("[redacted]") : msg);
  try {
    const res = await fetch(
      `https://graph.facebook.com/v18.0/${phoneNumberId}?fields=id,display_phone_number,verified_name,code_verification_status&access_token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(8000) }
    );
    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      display_phone_number?: string;
      verified_name?: string;
      code_verification_status?: string;
      error?: { message?: string; code?: number; error_data?: { details?: string } };
    };
    if (res.ok && data.id) {
      const who = `${data.display_phone_number ? ` for +${data.display_phone_number}` : ""}${data.verified_name ? ` (${data.verified_name})` : ""}`;
      // NOT_VERIFIED = Meta's free TEST number: the token works, but it only
      // delivers to numbers listed under WhatsApp → API Setup → "To".
      const testNumber = data.code_verification_status === "NOT_VERIFIED";
      return {
        ok: true,
        isTestNumber: testNumber,
        message: testNumber
          ? `Meta verified the token${who}. This is Meta's TEST number — it only delivers to numbers added under WhatsApp → API Setup → "To" (manage phone number list). Add your number there, then send the test message.`
          : `Meta verified the connection${who} — the hotel's WhatsApp number is live.`,
      };
    }
    const { explainWaError } = await import("@/lib/whatsapp");
    return {
      ok: false,
      message: redact(explainWaError(res.status, data.error?.code, data.error?.error_data?.details || data.error?.message || "")),
    };
  } catch {
    return {
      ok: false,
      message:
        "Verification pending — credentials are saved, but the server could not reach graph.facebook.com right now. Retry the test from a network with Meta access.",
    };
  }
}

/** POST /api/whatsapp/config — { action: "verify" } flips the connection live (or records why it cannot). */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin"]);
  if ("error" in auth) return auth.error;
  const { propertyId, sub, name: staffName } = auth.session;

  const body = await req.json().catch(() => ({}));
  if (String(body.action ?? "") !== "verify") {
    return NextResponse.json({ error: "Unknown action — use { action: 'verify' }" }, { status: 400 });
  }

  const cfg = await db.whatsAppConfig.findUnique({ where: { propertyId } });
  if (!cfg?.accessTokenEnc || !cfg.phoneNumberId) {
    return NextResponse.json(
      { error: "Save the Phone Number ID and Access Token first, then run Verify." },
      { status: 400 }
    );
  }
  const token = decryptJSON<{ token?: string }>(cfg.accessTokenEnc).token ?? "";
  if (!token) {
    return NextResponse.json({ error: "The stored token is unreadable — paste it again in step 1 and save." }, { status: 400 });
  }

  const result = await verifyWithMeta(cfg.phoneNumberId, token);

  await db.whatsAppConfig.update({
    where: { propertyId },
    data: {
      status: result.ok ? "connected" : "error",
      lastError: result.ok ? "" : result.message.slice(0, 500),
      lastCheckedAt: new Date(),
      ...(result.ok ? { connectedAt: new Date() } : {}),
    },
  });

  await logActivity({
    propertyId,
    staffId: sub,
    staffName,
    action: result.ok ? "WHATSAPP_VERIFY_OK" : "WHATSAPP_VERIFY_FAILED",
    entity: "whatsapp_config",
    entityId: cfg.id,
    details: result.message,
  });

  return NextResponse.json({ ok: result.ok, message: result.message });
}
