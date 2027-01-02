import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { logActivity } from "@/lib/business";

/** PATCH /api/referrals/[id] — rename, edit phone, or toggle active. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req, ["hotel_admin"]);
  if ("error" in auth) return auth.error;
  const propertyId = auth.session.propertyId;
  const { sub, name: staffName } = auth.session;
  const { id } = await params;

  const partner = await db.referralPartner.findFirst({ where: { id, propertyId } });
  if (!partner) return NextResponse.json({ error: "Partner not found" }, { status: 404 });

  const body = (await req.json().catch(() => null)) as
    | { name?: string; phone?: string; active?: boolean }
    | null;
  const data: { name?: string; phone?: string; active?: boolean } = {};
  const changes: string[] = [];

  if (body?.name !== undefined) {
    const v = String(body.name).trim().slice(0, 80);
    if (!v) return NextResponse.json({ error: "Name cannot be empty" }, { status: 400 });
    data.name = v;
    if (v !== partner.name) changes.push(`renamed → ${v}`);
  }
  if (body?.phone !== undefined) {
    data.phone = String(body.phone).trim().slice(0, 20);
    if (data.phone !== partner.phone) changes.push("phone updated");
  }
  if (body?.active !== undefined) {
    data.active = Boolean(body.active);
    changes.push(data.active ? "reactivated" : "deactivated");
  }

  const updated = await db.referralPartner.update({ where: { id: partner.id }, data });

  await logActivity({
    propertyId,
    staffId: sub,
    staffName,
    action: "REFERRAL_PARTNER_UPDATE",
    entity: "ReferralPartner",
    entityId: partner.id,
    details: `${partner.name} (${partner.code}) — ${changes.join(", ") || "no changes"}`,
  });

  return NextResponse.json({ partner: updated });
}

/** DELETE /api/referrals/[id] — remove a partner (its code stops linking new bookings). */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req, ["hotel_admin"]);
  if ("error" in auth) return auth.error;
  const propertyId = auth.session.propertyId;
  const { sub, name: staffName } = auth.session;
  const { id } = await params;

  const partner = await db.referralPartner.findFirst({ where: { id, propertyId } });
  if (!partner) return NextResponse.json({ error: "Partner not found" }, { status: 404 });

  await db.referralPartner.delete({ where: { id: partner.id } });

  await logActivity({
    propertyId,
    staffId: sub,
    staffName,
    action: "REFERRAL_PARTNER_DELETE",
    entity: "ReferralPartner",
    entityId: partner.id,
    details: `${partner.name} (${partner.code}) deleted`,
  });

  return NextResponse.json({ ok: true });
}
