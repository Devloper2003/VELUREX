import { db } from "@/lib/db";
import { ensureAppSchema } from "@/lib/db-migrate";

/**
 * Hotel-managed GST invoice number series.
 *
 * Each property owns a series: a prefix (e.g. "RK", "VXL") and a running
 * number (1, 2, 3…). The issued invoice number is
 *
 *     {prefix}-{number padded to 4 digits}     e.g. RK-0001, INV-0042
 *
 * The hotel owner manages both from Settings → Invoice Numbering: the prefix
 * and the next number (so a property can continue an existing offline series
 * by setting the counter to wherever it left off).
 *
 * Allocation is race-safe: the counter increments atomically inside Postgres
 * (`UPDATE … RETURNING`), never read-then-write. Allocation happens ONCE per
 * reservation — the issued number is stored on the reservation row and
 * returned verbatim on every later view/print/download/email, so numbers are
 * never burned by previews.
 */

/** Format the series number: prefix + "-" + zero-padded number. */
export function formatInvoiceNumber(prefix: string, n: number): string {
  return `${(prefix || "INV").trim().toUpperCase()}-${String(n).padStart(4, "0")}`;
}

/**
 * Return the invoice number for a reservation, allocating one from the
 * property's series on the first call. Stable forever after: the number is
 * persisted on the reservation row.
 */
export async function invoiceNumberFor(propertyId: string, reservationId: string): Promise<string> {
  await ensureAppSchema();

  const reservation = await db.reservation.findUnique({
    where: { id: reservationId },
    select: { invoiceNo: true },
  });
  if (reservation?.invoiceNo) return reservation.invoiceNo;

  // Atomic counter bump + prefix read in one round-trip (race-safe under
  // concurrent requests: Postgres serialises the row update).
  const rows = await db.$queryRawUnsafe<Array<{ invoicePrefix: string; issuedNumber: number | string }>>(
    `UPDATE "Property"
        SET "invoiceNextNumber" = "invoiceNextNumber" + 1
      WHERE "id" = $1
      RETURNING "invoicePrefix", "invoiceNextNumber" - 1 AS "issuedNumber"`,
    propertyId
  );
  const row = rows?.[0];
  const prefix = row?.invoicePrefix || "INV";
  const next = Number(row?.issuedNumber ?? 1);
  const invoiceNo = formatInvoiceNumber(prefix, next);

  await db.reservation.update({ where: { id: reservationId }, data: { invoiceNo } });

  return invoiceNo;
}
