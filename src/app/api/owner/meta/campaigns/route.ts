import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwner } from "@/lib/auth";
import { decryptJSON } from "@/lib/crypto";
import { logPlatformAction } from "@/lib/platform";
import { fetchAdCampaigns, setCampaignStatus } from "@/lib/meta";

/**
 * Owner console — live Meta ad campaigns for the platform ad account.
 *   GET  — campaigns + insights fetched live from the Marketing API (no stale
 *          mirrors: the owner always sees what Ads Manager shows)
 *   POST — { action: "set_status", campaignId, status } start/pause live.
 */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if ("error" in auth) return auth.error;

  const [tokenRow, adAccountRow] = await Promise.all([
    db.platformSetting.findFirst({ where: { key: "meta_access_token" } }),
    db.platformSetting.findFirst({ where: { key: "meta_ad_account_id" } }),
  ]);
  const token = tokenRow ? (tokenRow.encrypted ? decryptJSON<{ v?: string }>(tokenRow.value).v ?? "" : tokenRow.value) : "";
  const adAccountId = adAccountRow?.value ?? "";

  if (!token || !adAccountId) {
    return NextResponse.json({ configured: false, campaigns: [], summary: null, error: "" });
  }

  const result = await fetchAdCampaigns(adAccountId, token);
  if (result.error) {
    return NextResponse.json({ configured: true, campaigns: [], summary: null, error: result.error }, { status: 400 });
  }

  const campaigns = result.campaigns;
  const summary = {
    total: campaigns.length,
    active: campaigns.filter((c) => c.effectiveStatus.toUpperCase() === "ACTIVE").length,
    spend: Math.round(campaigns.reduce((s, c) => s + c.spend, 0) * 100) / 100,
    impressions: campaigns.reduce((s, c) => s + c.impressions, 0),
    clicks: campaigns.reduce((s, c) => s + c.clicks, 0),
    leads: campaigns.reduce((s, c) => s + c.leads, 0),
    reach: campaigns.reduce((s, c) => s + c.reach, 0),
  };

  return NextResponse.json({ configured: true, campaigns, summary, error: "" });
}

export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if ("error" in auth) return auth.error;
  const owner = auth.session;

  const body = await req.json().catch(() => ({}));
  if (String(body.action ?? "") !== "set_status") {
    return NextResponse.json({ error: "Unknown action — use { action: 'set_status' }" }, { status: 400 });
  }
  const campaignId = String(body.campaignId ?? "");
  const status = String(body.status ?? "");
  if (!campaignId || !["ACTIVE", "PAUSED"].includes(status)) {
    return NextResponse.json({ error: 'campaignId and status ("ACTIVE"|"PAUSED") are required' }, { status: 400 });
  }

  const tokenRow = await db.platformSetting.findFirst({ where: { key: "meta_access_token" } });
  const token = tokenRow ? (tokenRow.encrypted ? decryptJSON<{ v?: string }>(tokenRow.value).v ?? "" : tokenRow.value) : "";
  if (!token) return NextResponse.json({ error: "Connect the platform Meta account first." }, { status: 400 });

  const result = await setCampaignStatus(campaignId, token, status as "ACTIVE" | "PAUSED");
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  await logPlatformAction({
    actorId: owner.sub,
    actorName: owner.email,
    action: "META_CAMPAIGN_STATUS",
    entity: "meta_campaign",
    entityId: campaignId,
    details: `Platform campaign set to ${status} in Meta Ads Manager`,
  });

  return NextResponse.json({ ok: true });
}
