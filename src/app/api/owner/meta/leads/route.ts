import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwner } from "@/lib/auth";

/**
 * Owner console — cross-tenant Meta lead overview.
 * Every tenant's Meta leads are already isolated per property (MetaLead rows
 * are scoped by propertyId and the tenant dashboard only ever reads its own
 * rows); this endpoint aggregates the same rows for the platform team so they
 * can help tenants follow up, without mixing any other data.
 */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if ("error" in auth) return auth.error;

  const [recent, groupByProperty, groupByStatus, properties, newCounts] = await Promise.all([
    db.metaLead.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    db.metaLead.groupBy({ by: ["propertyId"], _count: { _all: true } }),
    db.metaLead.groupBy({ by: ["status"], _count: { _all: true } }),
    db.property.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true, city: true },
    }),
    db.metaLead.groupBy({ by: ["propertyId"], where: { status: "new" }, _count: { _all: true } }),
  ]);

  const nameById = new Map(properties.map((p) => [p.id, p]));

  const byProperty = groupByProperty
    .map((g) => ({
      propertyId: g.propertyId,
      propertyName: nameById.get(g.propertyId)?.name ?? "Unknown",
      city: nameById.get(g.propertyId)?.city ?? "",
      total: g._count._all,
      newLeads: newCounts.find((n) => n.propertyId === g.propertyId)?._count._all ?? 0,
    }))
    .sort((a, b) => b.total - a.total);

  return NextResponse.json({
    recent: recent.map((l) => ({
      ...l,
      propertyName: nameById.get(l.propertyId)?.name ?? "Unknown",
    })),
    byProperty,
    summary: {
      allTime: groupByProperty.reduce((s, g) => s + g._count._all, 0),
      new: groupByStatus.find((s) => s.status === "new")?._count._all ?? 0,
      contacted: groupByStatus.find((s) => s.status === "contacted")?._count._all ?? 0,
      converted: groupByStatus.find((s) => s.status === "converted")?._count._all ?? 0,
      lost: groupByStatus.find((s) => s.status === "lost")?._count._all ?? 0,
      businessesWithLeads: groupByProperty.length,
    },
  });
}
