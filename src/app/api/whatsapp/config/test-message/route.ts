import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import {
  confirmWhatsAppDelivery,
  explainMissingDelivery,
  getWhatsAppCreds,
  getWhatsAppPhoneNumberMeta,
  sendWhatsApp,
  sendWhatsAppTemplate,
} from "@/lib/whatsapp";
import type { WaDelivery } from "@/lib/whatsapp";

/**
 * POST /api/whatsapp/config/test-message — hotel_admin sends a WhatsApp
 * message to any phone number to prove the connection END-TO-END.
 *
 * "Meta accepted it" is not "it arrived". Meta answers 200 + id as soon as a
 * message is accepted, and with Meta's free TEST number it only delivers to
 * numbers listed under WhatsApp → API Setup → "To". So this route:
 *   1. sends a plain text (falls back to the approved "hello_world" template
 *      when Meta refuses a business-initiated text outside the 24h window);
 *   2. asks Meta for the real delivery status of that message;
 *   3. reports ok ONLY when the message actually reached the handset —
 *      otherwise it says exactly why and what to do.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin"]);
  if ("error" in auth) return auth.error;
  const { propertyId, name: staffName } = auth.session;

  const body = await req.json().catch(() => ({}));
  const toPhone = String(body.phone ?? "").trim();
  if (!toPhone) return NextResponse.json({ error: "A phone number is required" }, { status: 400 });

  const creds = await getWhatsAppCreds(propertyId);

  const plain = `✅ Test message from ${staffName} via Velurex HMS — your WhatsApp Cloud API connection is working.`;
  let message = await sendWhatsApp({ propertyId, toPhone, templateName: "custom", body: plain });
  const firstError = (message as unknown as { error?: string }).error ?? "";
  let viaTemplate = false;

  if (message.status === "failed" && creds && /131047|re-engagement|24h/i.test(firstError)) {
    const tpl = await sendWhatsAppTemplate(creds, toPhone, "hello_world", [
      `Test from ${staffName} (Velurex HMS): your WhatsApp connection is working.`,
    ]);
    if (tpl.status === "sent") {
      viaTemplate = true;
      message = await db.whatsAppMessage.update({
        where: { id: message.id },
        data: { status: "sent", providerId: tpl.providerId, sentAt: new Date(), body: tpl.body },
      });
    }
  }

  // Ask Meta what really happened to that message.
  let delivery: WaDelivery = "unknown";
  let deliveryError: { code?: number; title?: string; message?: string } | undefined;
  let sender: Awaited<ReturnType<typeof getWhatsAppPhoneNumberMeta>> = null;
  if (message.status === "sent" && creds && message.providerId) {
    const [meta, st] = await Promise.all([
      getWhatsAppPhoneNumberMeta(creds),
      confirmWhatsAppDelivery(creds, message.providerId),
    ]);
    sender = meta;
    delivery = st.delivery;
    deliveryError = st.error;
  }

  const rawError = (message as unknown as { error?: string }).error ?? "";
  const from = sender?.displayPhone ? ` from ${sender.displayPhone}` : "";
  const arrived = delivery === "delivered" || delivery === "read";

  let ok: boolean;
  let hint: string;
  if (message.status === "failed") {
    ok = false;
    hint = rawError || "Meta rejected the message — check the token and phone number.";
  } else if (message.status === "mock") {
    ok = false;
    hint = "Saved as a simulated message — no provider is connected yet. Run Verify to go live.";
  } else if (arrived) {
    ok = true;
    hint = `Delivered${delivery === "read" ? " and read" : ""} to ${toPhone}${from}${viaTemplate ? ' (as the "hello_world" template)' : ""}.`;
  } else if (delivery === "failed") {
    ok = false;
    hint = `Meta accepted the message${from} but could not deliver it: ${deliveryError?.message ?? deliveryError?.title ?? "recipient unreachable"}${deliveryError?.code ? ` (code ${deliveryError.code})` : ""}. Check that the number is on WhatsApp.`;
  } else {
    ok = false;
    hint = explainMissingDelivery(sender);
  }

  return NextResponse.json({
    ok,
    status: message.status,
    delivery,
    providerId: message.providerId,
    messageId: message.id,
    error: rawError,
    hint,
    sender: sender ? { phone: sender.displayPhone, name: sender.verifiedName, isTestNumber: sender.isTestNumber } : null,
  });
}
