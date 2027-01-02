import { db } from "@/lib/db";

/**
 * Lightweight runtime schema migration for additive columns.
 *
 * Why: schema pushes (prisma db push / migrations) run from a machine that has
 * DIRECT_URL. On the Workers deployment only the pooled DATABASE_URL secret
 * exists, so a column added to schema.prisma would 500 every query that
 * selects it until someone runs a migration by hand. These ALTERs are
 * additive-only (ADD COLUMN IF NOT EXISTS with a default) — idempotent, safe
 * to run on every cold start, and they take a row lock for milliseconds on
 * tables that are written row-by-row in normal operations.
 *
 * Guaranteed by callers: awaited before the first query that touches the new
 * columns (see requireAuth in src/lib/auth.ts, which awaits ensureAppSchema()
 * so every API route is covered, exactly once per isolate).
 */

const g = globalThis as unknown as { __vlxSchemaPromise?: Promise<void> };

const STATEMENTS: string[] = [
  // v2.15.0 — OTA booking source name + guest GST billing details
  `ALTER TABLE "Reservation" ADD COLUMN IF NOT EXISTS "otaName" TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE "Reservation" ADD COLUMN IF NOT EXISTS "guestGstin" TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE "Reservation" ADD COLUMN IF NOT EXISTS "companyName" TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE "Reservation" ADD COLUMN IF NOT EXISTS "companyAddress" TEXT NOT NULL DEFAULT ''`,
  // v2.15.0 — per-tenant Google OAuth credentials (encrypted at rest)
  `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "googleClientConfig" TEXT NOT NULL DEFAULT ''`,
  // v2.23.0 — guest address details (address/pincode for GST invoices)
  `ALTER TABLE "Guest" ADD COLUMN IF NOT EXISTS "pincode" TEXT NOT NULL DEFAULT ''`,
  // v2.26.0 — referral & travel-agent partner codes
  `CREATE TABLE IF NOT EXISTS "ReferralPartner" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'referral',
    "phone" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReferralPartner_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "ReferralPartner_propertyId_code_key" ON "ReferralPartner"("propertyId", "code")`,
  `ALTER TABLE "ReferralPartner" ADD CONSTRAINT "ReferralPartner_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE`,
  `ALTER TABLE "Reservation" ADD COLUMN IF NOT EXISTS "referralCode" TEXT NOT NULL DEFAULT ''`,
  // v2.18.0 — hotel-managed GST invoice number series
  `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "invoicePrefix" TEXT NOT NULL DEFAULT 'INV'`,
  `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "invoiceNextNumber" INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE "Reservation" ADD COLUMN IF NOT EXISTS "invoiceNo" TEXT NOT NULL DEFAULT ''`,
];

async function run(): Promise<void> {
  for (const sql of STATEMENTS) {
    try {
      await db.$executeRawUnsafe(sql);
    } catch (e) {
      // A failure here must never take the app down: log loudly and continue.
      // Routes that need the missing column will surface a clear DB error.
      console.error("[db-migrate] failed:", sql.slice(0, 60), e instanceof Error ? e.message : e);
    }
  }
}

/** Runs the additive migrations at most once per isolate. */
export function ensureAppSchema(): Promise<void> {
  g.__vlxSchemaPromise ??= run();
  return g.__vlxSchemaPromise;
}
