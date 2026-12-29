import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { sendWhatsApp } from "@/lib/whatsapp";

/**
 * Guest replies that arrived through the WhatsApp Cloud API webhook.
 *   GET  /api/whatsapp/inbound — newest first (limit 200).
 *   POST /api/whatsapp/inbound — reply to a guest: { inboundId, body } sends a
 *        custom message, marks the inbound item replied, and returns the
 *        provider result with a human-readable error when it fails.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin", "front_desk"]);
  if ("error" in auth) return auth.error;
  const { propertyId } = auth.session;

  const messages = await db.whatsAppInbound.findMany({
    where: { propertyId },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  const unread = messages.filter((m) => !m.repliedAt).length;
  return NextResponse.json({ messages, unread });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin", "front_desk"]);
  if ("error" in auth) return auth.error;
  const { propertyId } = auth.session;

  const body = await req.json().catch(() => ({}));
  const inboundId = String(body.inboundId ?? "");
  const reply = String(body.body ?? "").trim();
  if (!inboundId) return NextResponse.json({ error: "inboundId is required" }, { status: 400 });
  if (!reply) return NextResponse.json({ error: "A reply body is required" }, { status: 400 });

  const inbound = await db.whatsAppInbound.findFirst({
    where: { id: inboundId, propertyId },
  });
  if (!inbound) return NextResponse.json({ error: "Inbound message not found" }, { status: 404 });

  const message = await sendWhatsApp({
    propertyId,
    toPhone: inbound.fromPhone,
    templateName: "custom",
    body: reply.slice(0, 4000),
  });

  if (message.status !== "failed") {
    await db.whatsAppInbound.update({ where: { id: inbound.id }, data: { repliedAt: new Date() } });
  }

  return NextResponse.json({
    ok: message.status !== "failed",
    status: message.status,
    messageId: message.id,
  });
}
