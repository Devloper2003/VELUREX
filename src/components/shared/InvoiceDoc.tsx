"use client";

import { cn } from "@/lib/utils";
import { fmtDate, fmtDateShort, fmtDateTime, CATEGORY_LABELS, amountInWordsINR } from "@/lib/format";
import { money2, splitHalf, invoiceNotes, type InvoicePayload } from "@/lib/invoice-format";

/**
 * White-labeled GST tax invoice document (screen + print).
 * Every printed line belongs to the tenant's own hotel — no platform branding.
 * Shared by BillingView (invoice tab) and ReservationsView (row actions).
 */
export function InvoiceDoc({ inv, simple = false }: { inv: InvoicePayload; simple?: boolean }) {
  const placeOfSupply = inv.hotel.state || inv.hotel.city || "—";
  // Stay window: times render in the hotel's wall clock (Asia/Kolkata) only
  // when the stored instant carries them — date-only bookings stay date-only.
  const fmtStay = (iso: string) => {
    const d = new Date(iso);
    const date = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
    if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0) return date;
    return `${date}, ${d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" })}`;
  };
  const adults = inv.reservation.adults ?? 0;
  const children = inv.reservation.children ?? 0;
  const paxLine = `${adults} Adult${adults === 1 ? "" : "s"}${children > 0 ? ` · ${children} Child${children === 1 ? "" : "ren"}` : ""}`;
  // Simple (no-GST) bill totals — pre-GST amounts, no tax rows.
  const simpleTotal = Math.round((inv.subtotal - inv.discountTotal) * 100) / 100;
  const simpleBalance = Math.round((simpleTotal - inv.paid) * 100) / 100;
  const dueValue = simple ? simpleBalance : inv.balance;
  return (
    <div className="max-w-3xl mx-auto text-sm">
      {/* Header */}
      <div className="flex flex-wrap justify-between gap-4 border-b-2 border-pine-700 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          {inv.hotel.photoUrl ? (
            <img
              src={inv.hotel.photoUrl}
              alt={`${inv.hotel.name} logo`}
              className="h-16 w-16 shrink-0 rounded-xl border border-line bg-panel object-contain"
            />
          ) : null}
          <div className="min-w-0">
          <h2 className="font-display text-2xl font-semibold text-pine">{inv.hotel.name}</h2>
          <p className="text-xs text-muted-ink mt-1">
            {inv.hotel.address}{inv.hotel.address ? ", " : ""}{inv.hotel.city}{inv.hotel.state ? `, ${inv.hotel.state}` : ""}
          </p>
          <p className="text-xs text-muted-ink">
            {!simple && <>GSTIN: <b className="text-ink">{inv.hotel.gstin || "—"}</b></>}
            {inv.hotel.phone ? <> · Phone: {inv.hotel.phone}</> : null}
            {inv.hotel.email ? <> · {inv.hotel.email}</> : null}
          </p>
          </div>
        </div>
        <div className="sm:text-right">
          <p className="font-display text-lg font-semibold text-brass tracking-[0.2em]">{simple ? "INVOICE" : "TAX INVOICE"}</p>
          <p className="text-xs text-muted-ink mt-1">Invoice No: <b className="text-ink">{inv.invoiceNo}</b></p>
          <p className="text-xs text-muted-ink">Date: {fmtDateTime(inv.date)}</p>
          <p className="text-xs text-muted-ink">Place of Supply: <b className="text-ink">{placeOfSupply}</b></p>
        </div>
      </div>

      {/* Bill to + stay */}
      <div className="grid sm:grid-cols-2 gap-4 py-4 border-b border-line">
        <div>
          <p className="field-label">Bill To</p>
          <p className="font-medium text-pine">{inv.billTo.fullName}</p>
          <p className="text-xs text-muted-ink">{inv.billTo.address}{inv.billTo.address ? ", " : ""}{inv.billTo.city || "—"}{inv.billTo.pincode ? ` — ${inv.billTo.pincode}` : ""}</p>
          <p className="text-xs text-muted-ink">{inv.billTo.phone}{inv.billTo.email ? ` · ${inv.billTo.email}` : ""}</p>
          {inv.billTo.idType && (
            <p className="text-xs text-muted-ink capitalize">{inv.billTo.idType} {inv.billTo.idNumber}</p>
          )}
          {(inv.billTo.gstin || inv.billTo.companyName) && (
            <div className="mt-2 border-t border-dashed border-line pt-2">
              <p className="field-label">GST Billing Details</p>
              {inv.billTo.companyName && <p className="font-medium text-pine">{inv.billTo.companyName}</p>}
              {inv.billTo.gstin && (
                <p className="text-xs text-muted-ink">GSTIN: <b className="text-ink">{inv.billTo.gstin}</b></p>
              )}
              {inv.billTo.companyAddress && <p className="text-xs text-muted-ink">{inv.billTo.companyAddress}</p>}
            </div>
          )}
        </div>
        <div className="sm:text-right">
          <p className="field-label">Stay Details</p>
          <p className="text-xs">
            Room <b>{inv.reservation.room?.number ?? "—"}</b> ({inv.reservation.room?.roomType.name ?? "—"}) · Conf #{inv.reservation.confirmationNumber}
          </p>
          <p className="text-xs text-muted-ink">
            Check-in: <b className="text-ink">{fmtStay(inv.reservation.checkIn)}</b>
          </p>
          <p className="text-xs text-muted-ink">
            Check-out: <b className="text-ink">{fmtStay(inv.reservation.checkOut)}</b> · {inv.reservation.nights} night(s)
          </p>
          <p className="text-xs text-muted-ink">PAX: {paxLine}</p>
          {inv.reservation.groupCode && <p className="text-xs text-brass">Group: {inv.reservation.groupCode}</p>}
        </div>
      </div>

      {/* Line items */}
      <table className="w-full mt-4 min-w-[560px]">
        <thead>
          <tr className="border-b border-line-strong">
            <th className="text-left py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-ink pr-2">#</th>
            <th className="text-left py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-ink">Description</th>
            {!simple && <th className="text-left py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-ink">HSN/SAC</th>}
            <th className="text-right py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-ink">Qty</th>
            <th className="text-right py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-ink">Rate</th>
            {!simple && <th className="text-right py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-ink">Taxable</th>}
            {!simple && <th className="text-right py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-ink">GST%</th>}
            {!simple && <th className="text-right py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-ink">GST Amt</th>}
            <th className="text-right py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-ink">Amount</th>
          </tr>
        </thead>
        <tbody>
          {inv.lineItems.length === 0 && (
            <tr><td colSpan={simple ? 5 : 8} className="py-6 text-center text-muted-ink">No billable items on this folio.</td></tr>
          )}
          {inv.lineItems.map((li, idx) => (
            <tr key={li.id} className="border-b border-line/70 align-top">
              <td className="py-2 text-xs text-muted-ink">{idx + 1}</td>
              <td className="py-2">
                <span className="font-medium">{li.description.replace(/^POS [A-Za-z0-9-]+ — /, "")}</span>
                <span className="block text-[11px] text-muted-ink">
                  {CATEGORY_LABELS[li.category] ?? li.category} · {fmtDateShort(li.date)}
                </span>
              </td>
              {!simple && <td className="py-2 text-xs">{li.hsn}</td>}
              <td className="py-2 text-right whitespace-nowrap">{li.qty % 1 === 0 ? li.qty : li.qty.toFixed(2)}</td>
              <td className="py-2 text-right whitespace-nowrap">{money2(li.rate)}</td>
              {!simple && <td className="py-2 text-right whitespace-nowrap">{money2(li.taxable)}</td>}
              {!simple && <td className="py-2 text-right">{li.gstRate}%</td>}
              {!simple && <td className="py-2 text-right whitespace-nowrap">{money2(li.gstAmount)}</td>}
              <td className="py-2 text-right whitespace-nowrap font-medium">{money2(li.taxable)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Totals + CGST/SGST breakup */}
      <div className="grid sm:grid-cols-2 gap-4 mt-4">
        {!simple && (
        <div className="border border-line rounded-md p-3">
          <p className="field-label">GST Summary</p>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-line">
                <th className="text-left py-1.5 text-[10px] uppercase tracking-wider text-muted-ink">Rate</th>
                <th className="text-right py-1.5 text-[10px] uppercase tracking-wider text-muted-ink">Taxable</th>
                <th className="text-right py-1.5 text-[10px] uppercase tracking-wider text-muted-ink">CGST</th>
                <th className="text-right py-1.5 text-[10px] uppercase tracking-wider text-muted-ink">SGST</th>
              </tr>
            </thead>
            <tbody>
              {inv.taxBreakup.map((t) => (
                <tr key={t.gstRate} className="border-b border-line/60">
                  <td className="py-1.5">GST @ {t.gstRate}%</td>
                  <td className="py-1.5 text-right">{money2(t.taxable)}</td>
                  <td className="py-1.5 text-right">{money2(splitHalf(t.tax))}</td>
                  <td className="py-1.5 text-right">{money2(t.tax - splitHalf(t.tax))}</td>
                </tr>
              ))}
              {inv.taxBreakup.length === 0 && (
                <tr><td colSpan={4} className="py-3 text-center text-muted-ink">No taxable items</td></tr>
              )}
            </tbody>
          </table>
        </div>
        )}
        <div className="border border-line rounded-md p-3 self-start w-full">
          <p className="field-label">Invoice Totals</p>
          <div className="space-y-1.5 text-xs">
            {simple ? (
              <>
                <div className="flex justify-between"><span className="text-muted-ink">Room Charges</span><span>{money2(inv.lineItems.filter((li) => li.category === "room").reduce((s, li) => s + li.taxable, 0))}</span></div>
                <div className="flex justify-between"><span className="text-muted-ink">Food &amp; Other Services</span><span>{money2(inv.lineItems.filter((li) => li.category !== "room").reduce((s, li) => s + li.taxable, 0))}</span></div>
              </>
            ) : (
              <>
                <div className="flex justify-between"><span className="text-muted-ink">Subtotal</span><span>{money2(inv.subtotal)}</span></div>
                <div className="flex justify-between"><span className="text-muted-ink">Taxable Value</span><span>{money2(inv.taxableTotal)}</span></div>
                <div className="flex justify-between"><span className="text-muted-ink">Total GST (CGST + SGST)</span><span>{money2(inv.totalTax)}</span></div>
              </>
            )}
            {inv.promoDiscount && (
              <div className="flex justify-between text-ok">
                <span>Discount ({inv.promoDiscount.code})</span><span>−{money2(inv.discountTotal)}</span>
              </div>
            )}
            {!simple && (
              <div className="flex justify-between border-t border-line pt-1.5 font-semibold text-pine">
                <span>Grand Total</span><span className="font-display text-base">{money2(inv.grandTotal)}</span>
              </div>
            )}
            {simple && (
              <div className="flex justify-between border-t border-line pt-1.5 font-semibold text-pine">
                <span>Bill Total</span><span className="font-display text-base">{money2(simpleTotal)}</span>
              </div>
            )}
            <div className="flex justify-between"><span className="text-muted-ink">Total Paid</span><span className="text-ok">{money2(inv.paid)}</span></div>
            <div className="flex justify-between border-t-2 border-pine-700 pt-1.5 font-semibold">
              {/* A paid room advance must not read as a negative "balance due" —
                  show the credit as an advance on file instead. */}
              <span className={dueValue > 0 ? "text-warn" : "text-ok"}>
                {dueValue < 0 ? "Advance on file" : simple ? "Balance" : "Balance Due"}
              </span>
              <span className={cn("font-display text-base", dueValue > 0 ? "text-warn" : "text-ok")}>
                {money2(dueValue < 0 ? -dueValue : dueValue)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Amount in words */}
      <div className="mt-4 border border-line rounded-md bg-plaster/40 px-3 py-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-ink">Amount in words</p>
        <p className="text-xs font-medium text-pine italic">{amountInWordsINR(inv.grandTotal)}</p>
      </div>

      {/* Payments */}
      <div className="mt-4">
        <p className="field-label">Payment Summary</p>
        <table className="w-full text-xs">
          <tbody>
            {inv.payments.length === 0 && (
              <tr><td className="py-2 text-muted-ink">No payments recorded against this invoice.</td></tr>
            )}
            {inv.payments.map((p) => (
              <tr key={p.id} className="border-b border-line/60">
                <td className="py-1.5">{fmtDateTime(p.createdAt)}</td>
                <td className="py-1.5 uppercase font-medium">{p.method}</td>
                <td className="py-1.5 font-mono">{p.reference || "—"}</td>
                <td className="py-1.5 text-right whitespace-nowrap">{money2(p.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Billing notes — promo / early-departure / departure-posting explanations */}
      {invoiceNotes(inv).length > 0 && (
        <div className="mt-4 border border-brass/30 bg-brass-50/40 rounded-md p-3 print:break-inside-avoid">
          <p className="field-label text-brass">Billing Notes</p>
          <ul className="mt-1 space-y-1 text-xs text-ink list-disc pl-4">
            {invoiceNotes(inv).map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Declaration + signature block */}
      <div className="mt-6 flex flex-wrap justify-between items-end gap-6">
        <p className="text-[11px] text-muted-ink max-w-xs">
          Declaration: We declare that this invoice shows the actual price of the services described and that all
          particulars are true and correct. This is a computer-generated invoice.
        </p>
        <div className="text-center">
          <p className="text-xs font-medium text-ink">For <span className="font-semibold text-pine">{inv.hotel.name}</span></p>
          <div className="h-12" aria-hidden />
          <p className="text-[11px] text-muted-ink border-t border-line pt-1 min-w-[180px]">Authorised Signatory</p>
        </div>
      </div>

      <p className="text-center text-[11px] text-muted-ink border-t border-line mt-6 pt-3">
        {inv.hotel.name} · {inv.hotel.address}{inv.hotel.address ? ", " : ""}{inv.hotel.city} · GSTIN {inv.hotel.gstin || "—"} — Invoice {inv.invoiceNo}
      </p>
    </div>
  );
}
