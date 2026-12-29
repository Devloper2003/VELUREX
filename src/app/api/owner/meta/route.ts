import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwner } from "@/lib/auth";
import { encryptJSON, decryptJSON, maskSecret } from "@/lib/crypto";
import { logPlatformAction, setPlatformSetting } from "@/lib/platform";
import { verifyMetaCreds } from "@/lib/meta";

/**
 * Platform-level Meta (Facebook / Instagram / Ads) configuration — owner-only.
 *
 * Stored in PlatformSetting rows:
 *   meta_app_id        plain      Meta App id
 *   meta_app_secret    encrypted  {v} — never returned in full
 *   meta_page_id       plain      platform Facebook Page (optional)
 *   meta_instagram_id  plain      platform IG business id (optional)
 *   meta_ad_account_id plain      act_<id> used for campaign management
 *   meta_access_token  encrypted  {v} Page/System-user token with ads_management
 *   meta_status        plain      "connected" after a passing live test
 *   meta_last_checked_at plain    ISO timestamp of the last live test
 *
 * Tenants connect their own Meta in their dashboard (per-tenant MetaIntegration);
 * the platform config powers the owner's "Meta Ads & Leads" console.
 */

const KEYS = ["meta_app_id", "meta_app_secret", "meta_page_id", "meta_instagram_id", "meta_ad_account_id", "meta_access_token", "meta_status", "meta_last_checked_at"];

async function loadState() {
  const rows = await db.platformSetting.findMany({ where: { key: { in: KEYS } } });
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const tokenRow = byKey.get("meta_access_token");
  const token = tokenRow ? (tokenRow.encrypted ? decryptJSON<{ v?: string }>(tokenRow.value).v ?? "" : tokenRow.value) : "";
  const adAccountId = byKey.get("meta_ad_account_id")?.value ?? "";
  const configured = Boolean(token && adAccountId);
  const checkedRaw = byKey.get("meta_last_checked_at")?.value ?? "";
  const checkedMs = Date.parse(checkedRaw);

  return {
    configured,
    appId: byKey.get("meta_app_id")?.value ?? "",
    pageId: byKey.get("meta_page_id")?.value ?? "",
    instagramId: byKey.get("meta_instagram_id")?.value ?? "",
    adAccountId,
    tokenMasked: token ? maskSecret(token) : "",
    status: configured && byKey.get("meta_status")?.value === "connected" ? "connected" : "disconnected",
    lastCheckedAt: Number.isNaN(checkedMs) ? null : new Date(checkedMs).toISOString(),
  };
}

export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if ("error" in auth) return auth.error;
  return NextResponse.json(await loadState());
}

export async function PUT(req: NextRequest) {
  const auth = await requireOwner(req);
  if ("error" in auth) return auth.error;
  const owner = auth.session;

  const body = await req.json().catch(() => ({}));
  const appId = String(body.appId ?? "").trim();
  const appSecret = String(body.appSecret ?? "").trim();
  const pageId = String(body.pageId ?? "").trim();
  const instagramId = String(body.instagramId ?? "").trim();
  const adAccountId = String(body.adAccountId ?? "").trim().replace(/^act_/i, "");
  const accessToken = String(body.accessToken ?? "").trim();

  if (!adAccountId) return NextResponse.json({ error: "Ad Account ID (act_<id>) is required" }, { status: 400 });

  const state = await loadState();
  if (!accessToken && !state.tokenMasked) {
    return NextResponse.json({ error: "Access token is required" }, { status: 400 });
  }

  await setPlatformSetting("meta_app_id", appId, { updatedBy: owner.email });
  await setPlatformSetting("meta_page_id", pageId, { updatedBy: owner.email });
  await setPlatformSetting("meta_instagram_id", instagramId, { updatedBy: owner.email });
  await setPlatformSetting("meta_ad_account_id", adAccountId, { updatedBy: owner.email });
  if (accessToken) {
    await setPlatformSetting("meta_access_token", encryptJSON({ v: accessToken }), { encrypted: true, updatedBy: owner.email });
  }
  if (appSecret) {
    await setPlatformSetting("meta_app_secret", encryptJSON({ v: appSecret }), { encrypted: true, updatedBy: owner.email });
  }
  await setPlatformSetting("meta_status", "disconnected", { updatedBy: owner.email });

  await logPlatformAction({
    actorId: owner.sub,
    actorName: owner.email,
    action: "META_PLATFORM_CONFIG",
    entity: "platform_setting",
    entityId: "meta_access_token",
    details: `Platform Meta credentials saved (ad account ${adAccountId}${pageId ? `, page ${pageId}` : ""})`,
  });

  return NextResponse.json({ ok: true, ...(await loadState()) });
}

export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if ("error" in auth) return auth.error;
  const owner = auth.session;

  const body = await req.json().catch(() => ({}));
  if (String(body.action ?? "") !== "verify") {
    return NextResponse.json({ error: "Unknown action — use { action: 'verify' }" }, { status: 400 });
  }

  const row = await db.platformSetting.findFirst({ where: { key: "meta_access_token" } });
  const token = row ? (row.encrypted ? decryptJSON<{ v?: string }>(row.value).v ?? "" : row.value) : "";
  const state = await loadState();
  if (!token) {
    return NextResponse.json({ error: "Save the access token first, then verify." }, { status: 400 });
  }

  const result = await verifyMetaCreds(token, state.pageId);
  await setPlatformSetting("meta_status", result.ok ? "connected" : "error", { updatedBy: owner.email });
  await setPlatformSetting("meta_last_checked_at", new Date().toISOString(), { updatedBy: owner.email });
  await logPlatformAction({
    actorId: owner.sub,
    actorName: owner.email,
    action: result.ok ? "META_PLATFORM_TEST_OK" : "META_PLATFORM_TEST_FAILED",
    entity: "platform_setting",
    entityId: "meta_access_token",
    details: result.message,
  });

  return NextResponse.json({ ok: result.ok, message: result.message });
}
