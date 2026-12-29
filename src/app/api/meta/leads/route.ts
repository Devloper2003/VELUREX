import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { logActivity } from "@/lib/business";
import { getMetaCreds, syncLeadsFromPage } from "@/lib/meta";

/**
 * Meta Lead Ads:
 *   GET   — tenant's leads (newest first) + status counts
 *   POST  — { action: "sync" } backfills leads from every lead form on the Page
 *   PATCH — { id, status?, notes? } move a lead through the funnel
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin", "front_desk"]);
  if ("error" in auth) return auth.error;
  const { propertyId } = auth.session;

  const [leads, byStatus] = await Promise.all([
    db.metaLead.findMany({ where: { propertyId }, orderBy: { createdAt: "desc" }, take: 300 }),
    db.metaLead.groupBy({ by: ["status"], where: { propertyId }, _count: { _all: true } }),
  ]);

  return NextResponse.json({
    leads,
    summary: {
      total: leads.length,
      new: byStatus.find((s) => s.status === "new")?._count._all ?? 0,
      contacted: byStatus.find((s) => s.status === "contacted")?._count._all ?? 0,
      converted: byStatus.find((s) => s.status === "converted")?._count._all ?? 0,
      lost: byStatus.find((s) => s.status === "lost")?._count._all ?? 0,
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin"]);
  if ("error" in auth) return auth.error;
  const { propertyId, sub, name: staffName } = auth.session;

  const body = await req.json().catch(() => ({}));
  if (String(body.action ?? "") !== "sync") {
    return NextResponse.json({ error: "Unknown action — use { action: 'sync' }" }, { status: 400 });
  }

  const creds = await getMetaCreds(propertyId);
  if (!creds) return NextResponse.json({ error: "Connect Meta first (Connect tab), then sync." }, { status: 400 });

  const result = await syncLeadsFromPage(creds.pageId, creds.accessToken, propertyId);

  await logActivity({
    propertyId,
    staffId: sub,
    staffName,
    action: result.error ? "META_LEAD_SYNC_FAILED" : "META_LEAD_SYNC",
    entity: "meta_lead",
    entityId: "sync",
    details: result.error || `Synced ${result.fetched} leads from Meta — ${result.saved} new`,
  });

  if (result.error) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, ...result });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin", "front_desk"]);
  if ("error" in auth) return auth.error;
  const { propertyId, sub, name: staffName } = auth.session;

  const body = await req.json().catch(() => ({}));
  const id = String(body.id ?? "");
  if (!id) return NextResponse.json({ error: "Lead id is required" }, { status: 400 });

  const status = String(body.status ?? "");
  if (status && !["new", "contacted", "converted", "lost"].includes(status)) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }

  const lead = await db.metaLead.update({
    where: { id },
    data: {
      ...(status ? { status } : {}),
      ...(body.notes !== undefined ? { notes: String(body.notes).slice(0, 1000) } : {}),
    },
  }).catch(() => null);

  if (!lead || lead.propertyId !== propertyId) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  await logActivity({
    propertyId,
    staffId: sub,
    staffName,
    action: "META_LEAD_UPDATE",
    entity: "meta_lead",
    entityId: id,
    details: `Lead ${lead.name || lead.leadgenId}: ${status || "notes"} updated`,
  });

  return NextResponse.json({ ok: true, lead });
}
