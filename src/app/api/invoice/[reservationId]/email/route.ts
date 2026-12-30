import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { logActivity } from "@/lib/business";

/**
 * POST /api/invoice/[reservationId]/email — email the GST tax invoice to the
 * guest.
 *
 * Transport: Resend (HTTP API — works on Cloudflare Workers where SMTP sockets
 * don't). Configure two secrets and email sending goes live:
 *   wrangler secret put RESEND_API_KEY   (resend.com → API Keys)
 *   wrangler secret put RESEND_FROM      (e.g. "Hotel RK Residency <bill@yourdomain.com>")
 * Until RESEND_API_KEY exists the route answers 501 with that exact guidance —
 * no silent failures. The email body is the same white-labeled GST tax invoice
 * document the Print/Download buttons use.
 */

const RESEND_ENDPOINT = "https://api.resend.com/emails";

export async function POST(req: NextRequest, { params }: { params: Promise<{ reservationId: string }> }) {
  const auth = await requireAuth(req, ["hotel_admin", "front_desk"]);
  if ("error" in auth) return auth.error;
  const propertyId = auth.session.propertyId;
  const { reservationId } = await params;

  const apiKey = process.env.RESEND_API_KEY || "";
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "Email is not configured yet. Add RESEND_API_KEY and RESEND_FROM secrets (Cloudflare → Workers → velurex → Settings → Variables and Secrets, or `wrangler secret put RESEND_API_KEY`) and email sending goes live.",
        code: "EMAIL_NOT_CONFIGURED",
      },
      { status: 501 }
    );
  }

  const body = (await req.json().catch(() => null)) as { toEmail?: string } | null;
  const reservation = await db.reservation.findFirst({
    where: { id: reservationId, propertyId },
    include: {
      guest: { select: { fullName: true, phone: true, email: true } },
      property: { select: { name: true } },
    },
  });
  if (!reservation) return NextResponse.json({ error: "Reservation not found" }, { status: 404 });

  const to = String(body?.toEmail ?? "").trim() || reservation.guest.email.trim();
  if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
    return NextResponse.json(
      { error: "The guest has no email saved — add an email on the guest profile and try again." },
      { status: 400 }
    );
  }

  // Build the invoice document server-side from the same payload the UI uses.
  const invRes = await fetch(new URL(`/api/invoice/${reservationId}`, req.url), {
    headers: { cookie: req.headers.get("cookie") ?? "", authorization: req.headers.get("authorization") ?? "" },
  });
  if (!invRes.ok) {
    return NextResponse.json({ error: "Could not build the invoice document" }, { status: 502 });
  }
  const invoice = (await invRes.json()) as { invoiceNo: string; hotel: { name: string }; grandTotal: number };
  const { invoiceHtml } = await import("@/lib/invoice-format");
  const html = invoiceHtml(invoice as never);

  const from = process.env.RESEND_FROM || "Velurex HMS <onboarding@resend.dev>";
  const subject = `Tax Invoice ${invoice.invoiceNo} — ${reservation.property.name}`;

  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, html }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (!res.ok) {
      return NextResponse.json(
        {
          error: `Email provider refused the send: ${data.message || data.name || res.status}. If this mentions a domain, verify your sending domain at resend.com → Domains and set RESEND_FROM to an address on that domain.`,
          detail: data.message || String(res.status),
        },
        { status: 502 }
      );
    }

    await logActivity({
      propertyId,
      staffId: auth.session.sub,
      staffName: auth.session.name,
      action: "INVOICE_EMAILED",
      entity: "Reservation",
      entityId: reservation.id,
      details: `Invoice ${invoice.invoiceNo} emailed to ${to}`,
    });

    return NextResponse.json({ ok: true, to, emailId: data.id ?? null });
  } catch (e) {
    return NextResponse.json(
      { error: `Could not reach the email provider: ${e instanceof Error ? e.message.slice(0, 200) : "network error"}` },
      { status: 502 }
    );
  }
}
