import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { logActivity } from "@/lib/business";
import { encryptJSON, maskSecret, decryptJSON } from "@/lib/crypto";
import { verifyMetaCreds, genVerifyToken } from "@/lib/meta";

/**
 * Per-tenant Meta (Facebook Page / Instagram / Ad Account) connection.
 *   GET  — masked config + webhook URL
 *   PUT  — hotel_admin saves credentials (token + app secret encrypted at rest)
 *   POST — { action: "verify" } live-verifies against the Graph API and flips
 *          the connection to connected/error.
 */

function webhookUrlFrom(req: NextRequest): string {
  const proto = req.headers.get("x-forwarded-proto") ?? "https";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost:3000";
  return `${proto}://${host}/api/meta/webhook`;
}

function cleanAdAccount(v: string): string {
  return v.trim().replace(/^act_/i, "");
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { propertyId } = auth.session;

  const cfg = await db.metaIntegration.findUnique({ where: { propertyId } });
  let tokenHint = "";
  if (cfg?.accessTokenEnc) {
    tokenHint = maskSecret(decryptJSON<{ token?: string }>(cfg.accessTokenEnc).token ?? "");
  }
  const envSet = Boolean(process.env.META_ACCESS_TOKEN);

  return NextResponse.json({
    config: {
      appId: cfg?.appId ?? "",
      pageId: cfg?.pageId ?? "",
      instagramId: cfg?.instagramId ?? "",
      adAccountId: cfg?.adAccountId ?? "",
      hasToken: Boolean(cfg?.accessTokenEnc),
      tokenHint,
      verifyToken: cfg?.verifyToken ?? "",
      status: cfg?.status ?? "disconnected",
      lastError: cfg?.lastError ?? "",
      lastCheckedAt: cfg?.lastCheckedAt ?? null,
      connectedAt: cfg?.connectedAt ?? null,
    },
    provider: cfg?.status === "connected" ? "tenant" : envSet ? "platform" : "none",
    webhookUrl: webhookUrlFrom(req),
  });
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin"]);
  if ("error" in auth) return auth.error;
  const { propertyId, sub, name: staffName } = auth.session;

  const body = await req.json().catch(() => ({}));
  const appId = String(body.appId ?? "").trim();
  const pageId = String(body.pageId ?? "").trim();
  const instagramId = String(body.instagramId ?? "").trim();
  const adAccountId = cleanAdAccount(String(body.adAccountId ?? ""));
  const accessToken = String(body.accessToken ?? "").trim(); // blank = keep saved token
  const appSecret = String(body.appSecret ?? "").trim(); // blank = keep saved secret

  const existing = await db.metaIntegration.findUnique({ where: { propertyId } });

  const payload: Record<string, unknown> = {
    appId,
    pageId,
    instagramId,
    adAccountId,
    verifyToken: existing?.verifyToken || genVerifyToken(),
    status: "disconnected",
    lastError: "",
  };
  if (accessToken) payload.accessTokenEnc = encryptJSON({ token: accessToken });
  if (appSecret) payload.appSecretEnc = encryptJSON({ v: appSecret });

  const createData = {
    propertyId,
    appId,
    pageId,
    instagramId,
    adAccountId,
    verifyToken: payload.verifyToken as string,
    status: "disconnected",
    lastError: "",
    ...(accessToken ? { accessTokenEnc: encryptJSON({ token: accessToken }) } : {}),
    ...(appSecret ? { appSecretEnc: encryptJSON({ v: appSecret }) } : {}),
  };

  const cfg = await db.metaIntegration.upsert({
    where: { propertyId },
    update: payload,
    create: createData,
  });

  await logActivity({
    propertyId,
    staffId: sub,
    staffName,
    action: "META_CONFIG_SAVED",
    entity: "meta_integration",
    entityId: cfg.id,
    details: `Meta integration credentials saved (page ${pageId || "—"}${adAccountId ? `, ad account ${adAccountId}` : ""})`,
  });

  return NextResponse.json({ ok: true, id: cfg.id, verifyToken: cfg.verifyToken });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin"]);
  if ("error" in auth) return auth.error;
  const { propertyId, sub, name: staffName } = auth.session;

  const body = await req.json().catch(() => ({}));
  if (String(body.action ?? "") !== "verify") {
    return NextResponse.json({ error: "Unknown action — use { action: 'verify' }" }, { status: 400 });
  }

  const cfg = await db.metaIntegration.findUnique({ where: { propertyId } });
  const token = cfg?.accessTokenEnc ? decryptJSON<{ token?: string }>(cfg.accessTokenEnc).token ?? "" : "";
  if (!cfg || !token || !cfg.pageId) {
    return NextResponse.json(
      { error: "Save the Page ID and Access Token first, then run Verify." },
      { status: 400 }
    );
  }

  const result = await verifyMetaCreds(token, cfg.pageId);

  await db.metaIntegration.update({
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
    action: result.ok ? "META_VERIFY_OK" : "META_VERIFY_FAILED",
    entity: "meta_integration",
    entityId: cfg?.id ?? "",
    details: result.message,
  });

  return NextResponse.json({ ok: result.ok, message: result.message });
}
