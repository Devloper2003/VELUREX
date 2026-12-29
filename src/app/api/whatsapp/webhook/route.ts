import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

/**
 * Meta webhook endpoints (public — verified via hub.verify_token):
 *   GET  /api/whatsapp/webhook — subscription handshake: echo hub.challenge
 *        when hub.verify_token matches ANY tenant's saved verify token (or the
 *        platform WHATSAPP_VERIFY_TOKEN env).
 *   POST /api/whatsapp/webhook — delivery/status events + guest replies:
 *        · message status updates (sent/delivered/read/failed) update the
 *          matching WhatsAppMessage row by providerId
 *        · inbound guest messages are stored in WhatsAppInbound and surface in
 *          Dashboard → WhatsApp → Inbox; always ack 200 (Meta retries on
 *          non-200, so failures must never throw).
 */

interface WaWebhookValue {
  messaging_product?: string;
  metadata?: { display_phone_number?: string; phone_number_id?: string };
  contacts?: { profile?: { name?: string }; wa_id?: string }[];
  messages?: {
    from?: string;
    id?: string;
    type?: string;
    text?: { body?: string };
    button?: { text?: string };
    interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  }[];
  statuses?: {
    id?: string;
    status?: string; // sent | delivered | read | failed | deleted
    errors?: { title?: string; message?: string; error_data?: { details?: string } }[];
  }[];
}

interface WaWebhookChange {
  field?: string;
  value?: WaWebhookValue;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const mode = sp.get("hub.mode");
  const token = sp.get("hub.verify_token") ?? "";
  const challenge = sp.get("hub.challenge") ?? "";

  if (mode !== "subscribe" || !token) {
    return new NextResponse("Bad request", { status: 400 });
  }

  const envToken = process.env.WHATSAPP_VERIFY_TOKEN ?? "";
  let matched = envToken !== "" && token === envToken;
  if (!matched) {
    const cfg = await db.whatsAppConfig.findFirst({
      where: { verifyToken: token },
      select: { id: true },
    });
    matched = Boolean(cfg);
  }

  if (!matched) return new NextResponse("Forbidden", { status: 403 });
  return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
}

export async function POST(req: NextRequest) {
  // Always 200 so Meta does not retry-storm; every handler is failure-safe.
  try {
    const body = (await req.json().catch(() => null)) as
      | { object?: string; entry?: { changes?: WaWebhookChange[] }[] }
      | null;
    if (!body?.entry?.length) return NextResponse.json({ received: true });

    for (const entry of body.entry) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        if (!value?.metadata?.phone_number_id) continue;
        const phoneNumberId = value.metadata.phone_number_id;

        const cfg = await db.whatsAppConfig.findFirst({
          where: { phoneNumberId },
          select: { propertyId: true },
        });
        const propertyId = cfg?.propertyId;
        if (!propertyId) continue; // unknown tenant — ack and move on

        // ── Inbound guest messages ──
        for (const message of value.messages ?? []) {
          const text =
            message.text?.body ??
            message.button?.text ??
            message.interactive?.button_reply?.title ??
            message.interactive?.list_reply?.title ??
            (message.type === "media" || (message.type && message.type !== "text" && message.type !== "button" && message.type !== "interactive")
              ? `[${message.type} message]`
              : "");
          if (!text) continue;
          try {
            await db.whatsAppInbound.create({
              data: {
                propertyId,
                fromPhone: message.from ?? "",
                text: text.slice(0, 4000),
                waMessageId: message.id ?? "",
              },
            });
          } catch (e) {
            console.error("[wa-webhook inbound]", e);
          }
        }

        // ── Delivery / read / failure receipts ──
        for (const st of value.statuses ?? []) {
          if (!st.id || !st.status) continue;
          try {
            if (st.status === "failed") {
              const detail = st.errors?.[0]?.error_data?.details ?? st.errors?.[0]?.message ?? st.errors?.[0]?.title ?? "";
              await db.whatsAppMessage.updateMany({
                where: { propertyId, providerId: st.id },
                data: { status: "failed" },
              });
              if (detail) {
                await db.whatsAppConfig.updateMany({
                  where: { propertyId, status: "connected" },
                  data: { lastError: `Meta delivery failure: ${detail}`.slice(0, 500) },
                });
              }
            } else if (["sent", "delivered", "read"].includes(st.status)) {
              // Status ladder only moves forward; providerId rows start as "sent".
              await db.whatsAppMessage.updateMany({
                where: { propertyId, providerId: st.id, status: "sent" },
                data: {},
              });
            }
          } catch (e) {
            console.error("[wa-webhook status]", e);
          }
        }
      }
    }
  } catch {
    /* malformed payloads — still ack */
  }
  return NextResponse.json({ received: true });
}
