import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { logActivity } from "@/lib/business";
import { round2 } from "@/app/api/invoice/_shared";

/**
 * GET  /api/referrals — referral & travel-agent partners + per-code stats
 * POST /api/referrals — create a partner (name, type, phone) → auto code
 *
 * A partner code links to bookings at the front desk: the booking form's
 * Source (Agent / Referral) picker stores the partner's code on the
 * reservation, and this endpoint reports how many bookings and how much
 * revenue each code has brought.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const propertyId = auth.session.propertyId;

  const partners = await db.referralPartner.findMany({
    where: { propertyId },
    orderBy: [{ active: "desc" }, { createdAt: "desc" }],
  });

  const linked = await db.reservation.findMany({
    where: { propertyId, referralCode: { not: "" } },
    select: { referralCode: true, status: true, totalAmount: true },
  });

  const stats = new Map<string, { bookings: number; revenue: number; settled: number }>();
  for (const r of linked) {
    const s = stats.get(r.referralCode) ?? { bookings: 0, revenue: 0, settled: 0 };
    s.bookings += 1;
    s.revenue = round2(s.revenue + r.totalAmount);
    if (r.status === "checked_out") s.settled += 1;
    stats.set(r.referralCode, s);
  }

  return NextResponse.json({
    partners: partners.map((p) => ({
      id: p.id,
      name: p.name,
      code: p.code,
      type: p.type,
      phone: p.phone,
      active: p.active,
      createdAt: p.createdAt,
      stats: stats.get(p.code) ?? { bookings: 0, revenue: 0, settled: 0 },
    })),
    summary: {
      partners: partners.filter((p) => p.active).length,
      bookings: [...stats.values()].reduce((s, v) => s + v.bookings, 0),
      revenue: round2([...stats.values()].reduce((s, v) => s + v.revenue, 0)),
    },
  });
}

/** Generate a short, shareable code from the partner's name. */
function makeCode(name: string): string {
  const base = name.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6) || "REF";
  return `${base}-${Math.random().toString(36).toUpperCase().slice(2, 6)}`;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin", "front_desk"]);
  if ("error" in auth) return auth.error;
  const propertyId = auth.session.propertyId;
  const { sub, name: staffName } = auth.session;

  const body = (await req.json().catch(() => null)) as
    | { name?: string; type?: string; phone?: string }
    | null;
  const partnerName = String(body?.name ?? "").trim().slice(0, 80);
  const type = body?.type === "agent" ? "agent" : "referral";
  const phone = String(body?.phone ?? "").trim().slice(0, 20);
  if (!partnerName) return NextResponse.json({ error: "Partner name is required" }, { status: 400 });

  // Unique per property (retry on the rare code clash).
  let code = makeCode(partnerName);
  for (let i = 0; i < 5; i++) {
    const clash = await db.referralPartner.findFirst({ where: { propertyId, code } });
    if (!clash) break;
    code = makeCode(partnerName);
  }

  const partner = await db.referralPartner.create({
    data: { propertyId, name: partnerName, code, type, phone },
  });

  await logActivity({
    propertyId,
    staffId: sub,
    staffName,
    action: "REFERRAL_PARTNER_CREATE",
    entity: "ReferralPartner",
    entityId: partner.id,
    details: `${type === "agent" ? "Travel agent" : "Referral"} partner ${partnerName} — code ${code}`,
  });

  return NextResponse.json({ partner }, { status: 201 });
}
