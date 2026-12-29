import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { logActivity } from "@/lib/business";
import { fetchAdCampaigns, getMetaCreds, setCampaignStatus } from "@/lib/meta";

/**
 * Meta ad campaigns (Marketing API):
 *   GET  — stored campaigns + summary (from the last sync)
 *   POST — { action: "sync" } pulls campaigns + insights from Meta and mirrors
 *          them into MetaAdCampaign; { action: "set_status", campaignId,
 *          status: "ACTIVE" | "PAUSED" } starts/pauses a campaign live.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin", "front_desk"]);
  if ("error" in auth) return auth.error;
  const { propertyId } = auth.session;

  const campaigns = await db.metaAdCampaign.findMany({
    where: { propertyId },
    orderBy: { spend: "desc" },
    take: 100,
  });

  const summary = {
    total: campaigns.length,
    active: campaigns.filter((c) => c.status === "ACTIVE").length,
    spend: Math.round(campaigns.reduce((s, c) => s + c.spend, 0) * 100) / 100,
    impressions: campaigns.reduce((s, c) => s + c.impressions, 0),
    clicks: campaigns.reduce((s, c) => s + c.clicks, 0),
    leads: campaigns.reduce((s, c) => s + c.leads, 0),
    reach: campaigns.reduce((s, c) => s + c.reach, 0),
  };

  return NextResponse.json({ campaigns, summary });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin"]);
  if ("error" in auth) return auth.error;
  const { propertyId, sub, name: staffName } = auth.session;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");

  if (action === "set_status") {
    const campaignId = String(body.campaignId ?? "");
    const status = String(body.status ?? "");
    if (!campaignId || !["ACTIVE", "PAUSED"].includes(status)) {
      return NextResponse.json({ error: 'campaignId and status ("ACTIVE"|"PAUSED") are required' }, { status: 400 });
    }
    const creds = await getMetaCreds(propertyId);
    if (!creds) return NextResponse.json({ error: "Connect Meta first (Connect tab)." }, { status: 400 });

    const result = await setCampaignStatus(campaignId, creds.accessToken, status as "ACTIVE" | "PAUSED");
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

    await db.metaAdCampaign.updateMany({
      where: { propertyId, campaignId },
      data: { status, syncedAt: new Date() },
    });
    await logActivity({
      propertyId,
      staffId: sub,
      staffName,
      action: "META_CAMPAIGN_STATUS",
      entity: "meta_ad_campaign",
      entityId: campaignId,
      details: `Campaign set to ${status} in Meta Ads Manager`,
    });
    return NextResponse.json({ ok: true });
  }

  if (action !== "sync") {
    return NextResponse.json({ error: "Unknown action — use sync or set_status" }, { status: 400 });
  }

  const creds = await getMetaCreds(propertyId);
  if (!creds) return NextResponse.json({ error: "Connect Meta first (Connect tab), then sync." }, { status: 400 });

  const result = await fetchAdCampaigns(creds.adAccountId, creds.accessToken);
  if (result.error) return NextResponse.json({ error: result.error }, { status: 400 });

  for (const c of result.campaigns) {
    await db.metaAdCampaign.upsert({
      where: { propertyId_campaignId: { propertyId, campaignId: c.campaignId } },
      update: {
        name: c.name, objective: c.objective, status: c.status, effectiveStatus: c.effectiveStatus,
        dailyBudget: c.dailyBudget, lifetimeBudget: c.lifetimeBudget, spend: c.spend,
        impressions: c.impressions, clicks: c.clicks, leads: c.leads, reach: c.reach,
        syncedAt: new Date(),
      },
      create: { propertyId, ...c, syncedAt: new Date() },
    });
  }

  await logActivity({
    propertyId,
    staffId: sub,
    staffName,
    action: "META_CAMPAIGN_SYNC",
    entity: "meta_ad_campaign",
    entityId: "sync",
    details: `Synced ${result.campaigns.length} ad campaigns from Meta Marketing API`,
  });

  return NextResponse.json({ ok: true, synced: result.campaigns.length });
}
