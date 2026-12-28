import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwner } from "@/lib/auth";
import { demoScope, notDemoTenant } from "@/lib/owner-demo";

/**
 * GET /api/owner/users — staff users with search/filter/pagination.
 *
 * Data isolation rules:
 * - `businessId=<id>` returns ONLY that business's staff. The explicit
 *   selection IS the owner's intent, so it fully replaces the default
 *   scope — the result is never mixed with any other company's accounts.
 *   (The old `{ equals, notIn: demoIds }` shape was self-contradictory and
 *   returned zero rows for a demo business picked on purpose.)
 * - Without businessId, demo tenants stay hidden from the real owner
 *   (unless the demo-data toggle is on).
 * - The response also carries `businesses` (id, name, city, staff count)
 *   for the company filter dropdown, and `last7` — a server-computed count
 *   of distinct staff in the CURRENT scope who logged in during the last
 *   7 days (previously miscounted client-side beyond page size).
 */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if ("error" in auth) return auth.error;
  const scope = await demoScope(auth.session, req);

  const sp = req.nextUrl.searchParams;
  const search = sp.get("search")?.trim() ?? "";
  const role = sp.get("role") ?? "";
  const status = sp.get("status") ?? "";
  const businessId = sp.get("businessId")?.trim() ?? "";
  const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(50, Math.max(5, parseInt(sp.get("pageSize") ?? "12", 10) || 12));

  const where: Record<string, unknown> = businessId
    ? { propertyId: businessId }
    : { ...notDemoTenant(scope) };
  if (search) {
    where.OR = [{ name: { contains: search, mode: "insensitive" } }, { email: { contains: search, mode: "insensitive" } }];
  }
  if (role) where.role = role;
  if (status === "active") where.active = true;
  if (status === "inactive") where.active = false;

  const weekAgo = new Date(Date.now() - 7 * 86400000);

  const [total, users, scopedStaff, loginEvents, bizRows, staffCounts] = await Promise.all([
    db.staff.count({ where }),
    db.staff.findMany({
      where,
      include: { property: { select: { id: true, name: true, city: true, subscriptionStatus: true } } },
      orderBy: [{ lastLoginAt: { sort: "desc", nulls: "last" } }, { createdAt: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    // every staff id in scope — basis for the scoped last-7d login count
    db.staff.findMany({ where, select: { id: true } }),
    db.activityLog.findMany({
      where: { action: "LOGIN" },
      orderBy: { createdAt: "desc" },
      take: 1000,
    }),
    // company filter list (demo tenants hidden for the real owner)
    db.property.findMany({
      where: scope.includeDemo ? {} : { id: { notIn: scope.demoIds } },
      select: { id: true, name: true, city: true },
      orderBy: { name: "asc" },
    }),
    db.staff.groupBy({ by: ["propertyId"], _count: true }),
  ]);

  const scopedIds = new Set(scopedStaff.map((s) => s.id));
  const lastLogins = new Map<string, Date>();
  const recentIds = new Set<string>();
  for (const ev of loginEvents) {
    if (!lastLogins.has(ev.staffId)) lastLogins.set(ev.staffId, ev.createdAt);
    if (ev.createdAt >= weekAgo && scopedIds.has(ev.staffId)) recentIds.add(ev.staffId);
  }

  const countMap = new Map(staffCounts.map((c) => [c.propertyId, c._count]));
  const businesses = bizRows.map((p) => ({ id: p.id, name: p.name, city: p.city, count: countMap.get(p.id) ?? 0 }));

  return NextResponse.json({
    users: users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      active: u.active,
      mustChangePassword: u.mustChangePassword,
      lastLoginAt: u.lastLoginAt,
      recentLogin: lastLogins.get(u.id) ?? null,
      property: u.property,
      createdAt: u.createdAt,
    })),
    total, page, pageSize, pages: Math.ceil(total / pageSize),
    last7: recentIds.size,
    businesses,
  });
}
