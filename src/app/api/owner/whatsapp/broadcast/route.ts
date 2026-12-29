import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwner } from "@/lib/auth";
import { decryptJSON } from "@/lib/crypto";
import { getPlatformSetting } from "@/lib/platform";
import { sendViaCloudApi } from "@/lib/whatsapp";
import { logPlatformAction } from "@/lib/platform";

/**
 * Software-owner WhatsApp broadcast — send messages from the PLATFORM number
 * to hotel owners (business contacts) and related numbers.
 *   GET  — recipients (every business + its admin contacts), platform send
 *          capability and the last 100 broadcast messages.
 *   POST — { body, recipients: [{phone, name?, businessId?, businessName?}] }
 *          sends one message per recipient through the platform Cloud API.
 */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if ("error" in auth) return auth.error;

  const [token, phoneId] = await Promise.all([
    getPlatformSetting("whatsapp_token"),
    getPlatformSetting("whatsapp_phone_id"),
  ]);
  const displayPhone = await getPlatformSetting("whatsapp_display_phone");

  const businesses = await db.property.findMany({
    where: { deletedAt: null, isDemo: false },
    select: {
      id: true, name: true, city: true, phone: true, email: true,
      subscriptionStatus: true,
      staff: { where: { role: "hotel_admin", active: true }, select: { name: true, phone: true, email: true }, take: 3 },
    },
    orderBy: { name: "asc" },
  });

  const history = await db.platformWhatsAppMessage.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return NextResponse.json({
    canSend: Boolean(token && phoneId),
    displayPhone: displayPhone ?? "",
    tokenMasked: token ? mask(token) : "",
    recipients: businesses.map((b) => {
      const admin = b.staff.find((s) => s.phone);
      return {
        businessId: b.id,
        businessName: b.name,
        city: b.city,
        phone: admin?.phone || b.phone,
        name: admin?.name || b.name,
        email: b.email,
        subscriptionStatus: b.subscriptionStatus,
        fromAdminAccount: Boolean(admin?.phone),
      };
    }),
    history,
  });
}

function mask(token: string): string {
  return token ? `${token.slice(0, 4)}${"•".repeat(10)}${token.slice(-2)}` : "";
}

export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if ("error" in auth) return auth.error;
  const owner = auth.session;

  const body = await req.json().catch(() => ({}));
  const text = String(body.body ?? "").trim();
  const recipients = Array.isArray(body.recipients) ? body.recipients : [];
  if (!text) return NextResponse.json({ error: "A message body is required" }, { status: 400 });
  if (!recipients.length) return NextResponse.json({ error: "Pick at least one recipient" }, { status: 400 });
  if (text.length > 4000) return NextResponse.json({ error: "Message is too long (max 4000 characters)" }, { status: 400 });

  const [tokenRow, phoneId] = await Promise.all([
    getPlatformSetting("whatsapp_token"),
    getPlatformSetting("whatsapp_phone_id"),
  ]);
  const token = tokenRow ? (await resolvePlatformToken()) : "";
  if (!token || !phoneId) {
    return NextResponse.json(
      { error: "The platform WhatsApp Cloud API is not connected yet — set it up in Platform Settings → Integrations → WhatsApp API first." },
      { status: 400 }
    );
  }

  const creds = { accessToken: token, phoneNumberId: phoneId, source: "platform" as const };
  const results: { phone: string; status: string; error: string }[] = [];

  for (const r of recipients.slice(0, 100)) {
    const phone = String(r.phone ?? "").trim();
    if (!phone) {
      results.push({ phone: "", status: "failed", error: "No phone number on file" });
      await db.platformWhatsAppMessage.create({
        data: {
          businessId: String(r.businessId ?? ""), businessName: String(r.businessName ?? ""),
          toPhone: "", toName: String(r.name ?? ""), body: text,
          status: "failed", error: "No phone number on file", sentBy: owner.email,
        },
      });
      continue;
    }
    const result = await sendViaCloudApi(creds, phone, text);
    results.push({ phone, status: result.status, error: result.error });
    await db.platformWhatsAppMessage.create({
      data: {
        businessId: String(r.businessId ?? ""), businessName: String(r.businessName ?? ""),
        toPhone: phone, toName: String(r.name ?? ""), body: text,
        status: result.status, error: result.error.slice(0, 500), providerId: result.providerId,
        sentBy: owner.email,
      },
    });
  }

  const sent = results.filter((r) => r.status === "sent").length;
  await logPlatformAction({
    actorId: owner.sub,
    actorName: owner.email,
    action: "WHATSAPP_BROADCAST",
    entity: "platform_whatsapp_message",
    entityId: "broadcast",
    details: `Broadcast to ${recipients.length} recipients — ${sent} sent, ${recipients.length - sent} failed`,
  });

  return NextResponse.json({ ok: true, sent, failed: recipients.length - sent, results });
}

async function resolvePlatformToken(): Promise<string> {
  const row = await db.platformSetting.findFirst({ where: { key: "whatsapp_token" } });
  if (!row) return "";
  return row.encrypted ? decryptJSON<{ v?: string }>(row.value).v ?? "" : row.value;
}
