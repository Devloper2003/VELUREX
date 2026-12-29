import { db } from "@/lib/db";
import { startOfDay, endOfDay } from "@/lib/business";
import { decryptJSON } from "@/lib/crypto";

/**
 * WhatsApp Business API integration.
 * Credentials resolve per tenant: when a property has connected its own
 * WhatsApp Cloud API (Settings → WhatsApp API), messages use those encrypted
 * credentials; otherwise they fall back to the platform-wide env config, and
 * when neither exists messages are logged with status "mock" (simulated) so
 * the whole flow remains testable in development.
 */

interface SendArgs {
  propertyId: string;
  toPhone: string;
  templateName: string;
  body: string;
  reservationId?: string | null;
}

export interface WhatsAppCreds {
  accessToken: string;
  phoneNumberId: string;
  source: "tenant" | "platform";
}

/**
 * Resolve the WhatsApp Cloud API credentials for a property.
 * 1. Tenant-owned config (Settings → WhatsApp API), only when status is "connected".
 * 2. Platform-wide config — owner-configured (Platform Settings → WhatsApp API,
 *    stored encrypted) first, then the WHATSAPP_TOKEN + WHATSAPP_PHONE_ID env
 *    bootstrap fallback.
 * Returns null when neither is configured → caller logs a "mock" message.
 */
export async function getWhatsAppCreds(propertyId: string): Promise<WhatsAppCreds | null> {
  const cfg = await db.whatsAppConfig.findUnique({ where: { propertyId } });
  if (cfg && cfg.status === "connected" && cfg.phoneNumberId && cfg.accessTokenEnc) {
    const secret = decryptJSON<{ token?: string }>(cfg.accessTokenEnc);
    if (secret.token) {
      return { accessToken: secret.token, phoneNumberId: cfg.phoneNumberId, source: "tenant" };
    }
  }
  const { getPlatformSetting } = await import("@/lib/platform");
  const [dbToken, dbPhoneId] = await Promise.all([
    getPlatformSetting("whatsapp_token"),
    getPlatformSetting("whatsapp_phone_id"),
  ]);
  if (dbToken && dbPhoneId) {
    return { accessToken: dbToken, phoneNumberId: dbPhoneId, source: "platform" };
  }
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_ID;
  if (token && phoneId) return { accessToken: token, phoneNumberId: phoneId, source: "platform" };
  return null;
}

/** Send via Meta Cloud API with the given credentials. Returns provider status + id + the raw Meta error when failed. */
export async function sendViaCloudApi(
  creds: WhatsAppCreds,
  toPhone: string,
  body: string
): Promise<{ status: "sent" | "failed"; providerId: string; error: string }> {
  try {
    const res = await fetch(`https://graph.facebook.com/v18.0/${creds.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${creds.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: toPhone.replace(/\s|\+/g, ""),
        type: "text",
        text: { body },
      }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json().catch(() => ({})) as {
      messages?: { id?: string }[];
      error?: { message?: string; code?: number; error_subcode?: number; error_data?: { details?: string } };
    };
    if (res.ok) {
      return { status: "sent", providerId: data?.messages?.[0]?.id || "", error: "" };
    }
    const detail = data?.error?.error_data?.details || data?.error?.message || "";
    return { status: "failed", providerId: "", error: explainWaError(res.status, data?.error?.code, detail) };
  } catch (e) {
    return {
      status: "failed",
      providerId: "",
      error: e instanceof Error && e.name === "TimeoutError"
        ? "Meta did not respond within 10s — check the server's internet access to graph.facebook.com."
        : "Network error reaching graph.facebook.com — check the server's internet access.",
    };
  }
}

// ── Delivery truth + sender-number facts ──────────────────────────────────
// Meta answers "200 OK" with a message id as soon as it ACCEPTS a message —
// it says nothing about delivery. With Meta's free TEST number the message is
// only delivered to recipient numbers that are listed (and verified) under
// WhatsApp → API Setup → "To"; to anyone else Meta accepts and silently drops
// it. So every test send asks Meta for the real status of that message id.

export type WaDelivery = "delivered" | "sent" | "read" | "failed" | "unknown";

export interface WaMessageStatus {
  delivery: WaDelivery;
  /** Meta's own error (code + message) when the message failed. */
  error?: { code?: number; title?: string; message?: string };
}

export interface WaPhoneNumberMeta {
  displayPhone: string;
  verifiedName: string;
  qualityRating: string;
  /** NOT_VERIFIED = Meta's test number (only delivers to verified recipients). */
  codeVerificationStatus: string;
  isTestNumber: boolean;
}

async function graphGet(creds: WhatsAppCreds, path: string): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  try {
    const res = await fetch(`https://graph.facebook.com/v18.0/${path}`, {
      headers: { Authorization: `Bearer ${creds.accessToken}` },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    return { ok: res.ok, status: res.status, data: (await res.json().catch(() => ({}))) as Record<string, unknown> };
  } catch {
    return { ok: false, status: 0, data: {} };
  }
}

/** What Meta knows right now about one sent message (by provider message id). */
export async function getWhatsAppMessageStatus(creds: WhatsAppCreds, messageId: string): Promise<WaMessageStatus> {
  const r = await graphGet(creds, messageId);
  if (!r.ok) return { delivery: "unknown" };
  const statuses = (Array.isArray(r.data.statuses) ? r.data.statuses : []) as {
    status?: string;
    error?: { code?: number; title?: string; message?: string };
  }[];
  if (statuses.length === 0) return { delivery: "unknown" };
  // The newest status entry is the current state (failed > read > delivered > sent).
  const order: WaDelivery[] = ["failed", "read", "delivered", "sent", "unknown"];
  let delivery: WaDelivery = "unknown";
  let error: WaMessageStatus["error"];
  for (const st of statuses) {
    const d = (st.status ?? "unknown") as WaDelivery;
    if (order.indexOf(d) < order.indexOf(delivery)) delivery = d;
    if (d === "failed") error = st.error;
  }
  return { delivery, error };
}

/**
 * Poll Meta briefly for the real delivery result. Acceptance alone is not
 * proof: an unlisted recipient on a test number stays "sent" (or nothing).
 */
export async function confirmWhatsAppDelivery(
  creds: WhatsAppCreds,
  messageId: string,
  opts: { attempts?: number; delayMs?: number } = {},
): Promise<WaMessageStatus> {
  const attempts = opts.attempts ?? 4;
  const delayMs = opts.delayMs ?? 1200;
  let last: WaMessageStatus = { delivery: "unknown" };
  for (let i = 0; i < attempts; i++) {
    last = await getWhatsAppMessageStatus(creds, messageId);
    if (last.delivery === "delivered" || last.delivery === "read" || last.delivery === "failed") return last;
    await new Promise((r) => setTimeout(r, delayMs));
  }
  return last;
}

/** Send an approved template message — the only route outside the 24h window. */
export async function sendWhatsAppTemplate(
  creds: WhatsAppCreds,
  toPhone: string,
  name: string,
  params: string[],
  language = "en_US",
): Promise<{ status: "sent" | "failed"; providerId: string; error: string; body: string }> {
  try {
    const res = await fetch(`https://graph.facebook.com/v18.0/${creds.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${creds.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: toPhone.replace(/\s|\+/g, ""),
        type: "template",
        template: {
          name,
          language: { code: language },
          components: [{ type: "body", parameters: params.map((t) => ({ type: "text", text: t })) }],
        },
      }),
      signal: AbortSignal.timeout(10000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      messages?: { id?: string }[];
      error?: { message?: string; code?: number; error_data?: { details?: string } };
    };
    if (res.ok) return { status: "sent", providerId: data.messages?.[0]?.id ?? "", error: "", body: `[Template ${name}] ${params.join(" ")}` };
    return { status: "failed", providerId: "", error: explainWaError(res.status, data.error?.code, data.error?.error_data?.details || data.error?.message), body: "" };
  } catch (e) {
    return { status: "failed", providerId: "", error: e instanceof Error ? `Template send failed: ${e.message}` : "Template send failed", body: "" };
  }
}

/** Sender-number facts — tells a Meta TEST number from a real business line. */
export async function getWhatsAppPhoneNumberMeta(creds: WhatsAppCreds): Promise<WaPhoneNumberMeta | null> {
  const r = await graphGet(creds, creds.phoneNumberId);
  if (!r.ok) return null;
  const status = String(r.data.code_verification_status ?? "");
  return {
    displayPhone: String(r.data.display_phone_number ?? ""),
    verifiedName: String(r.data.verified_name ?? ""),
    qualityRating: String(r.data.quality_rating ?? ""),
    codeVerificationStatus: status,
    isTestNumber: status === "NOT_VERIFIED",
  };
}

/** The human next-step when a message was accepted but did not arrive. */
export function explainMissingDelivery(sender: WaPhoneNumberMeta | null): string {
  const from = sender?.displayPhone ? ` from ${sender.displayPhone}` : "";
  if (!sender || sender.isTestNumber) {
    return `Meta accepted the message${from} but did not deliver it. ${
      sender?.displayPhone ?? "This"
    } is Meta's TEST number: it only delivers to numbers on your app's recipient list. Open Meta App Dashboard → WhatsApp → API Setup → "To" → Manage phone number list → add ${"{your number}"} and verify the SMS code, then send again.`;
  }
  return `Meta accepted the message${from} but has not confirmed delivery. Make sure the recipient number is on WhatsApp; for a business-initiated text outside the 24h window use an approved template.`;
}

/** Translate Meta's raw error codes into the exact next step for the hotel. */
export function explainWaError(httpStatus: number, code?: number, detail?: string): string {
  const base = detail || `Meta API responded with HTTP ${httpStatus}${code ? ` (code ${code})` : ""}.`;
  if (code === 131026 || base.includes("not in an allowed list") || base.includes("recipient phone number")) {
    return `${base} — in Meta App Dashboard → WhatsApp → API Setup, add this recipient as a Test Number while the app is in Development mode (live numbers need the business verified).`;
  }
  if (code === 131047 || base.includes("re-engagement") || base.includes("24")) {
    return `${base} — a business-initiated free-text message is only allowed within 24h of the guest's last reply; outside it, send an approved template.`;
  }
  if (code === 190 || httpStatus === 401 || base.includes("access token")) {
    return `${base} — the access token expired or was revoked; paste a fresh one in step 1 and verify again.`;
  }
  if (code === 100 || httpStatus === 404) {
    return `${base} — the Phone Number ID looks wrong; copy it again from Meta App Dashboard → WhatsApp → API Setup.`;
  }
  return base;
}

/**
 * Upload a PNG/JPEG to the Meta Cloud API media endpoint and send it as an
 * image message with a caption. Returns "sent"/"failed" + provider message id.
 * A failed media upload or send is always a clean "failed" — callers fall back
 * to the plain-text send.
 */
export async function sendViaCloudApiImage(
  creds: WhatsAppCreds,
  toPhone: string,
  image: Buffer,
  caption: string
): Promise<{ status: "sent" | "failed"; providerId: string; error: string }> {
  try {
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("file", new Blob([new Uint8Array(image)], { type: "image/png" }), "kot.png");
    const upRes = await fetch(`https://graph.facebook.com/v18.0/${creds.phoneNumberId}/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${creds.accessToken}` },
      body: form,
      signal: AbortSignal.timeout(15000),
    });
    const upData = (await upRes.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
    const mediaId = upData.id;
    if (!upRes.ok || !mediaId) {
      return { status: "failed", providerId: "", error: `Media upload failed: ${upData.error?.message ?? `HTTP ${upRes.status}`}` };
    }

    const res = await fetch(`https://graph.facebook.com/v18.0/${creds.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${creds.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: toPhone.replace(/\s|\+/g, ""),
        type: "image",
        image: { id: mediaId, caption: caption.slice(0, 1024) },
      }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json().catch(() => ({})) as {
      messages?: { id?: string }[];
      error?: { message?: string; code?: number; error_data?: { details?: string } };
    };
    if (res.ok) {
      return { status: "sent", providerId: data?.messages?.[0]?.id || "", error: "" };
    }
    return { status: "failed", providerId: "", error: explainWaError(res.status, data?.error?.code, data?.error?.error_data?.details || data?.error?.message) };
  } catch (e) {
    return {
      status: "failed",
      providerId: "",
      error: e instanceof Error ? `Media send failed: ${e.message}` : "Media send failed: network error",
    };
  }
}
export async function sendWhatsApp({ propertyId, toPhone, templateName, body, reservationId }: SendArgs) {
  const creds = await getWhatsAppCreds(propertyId);

  let status: "mock" | "sent" | "failed" = "mock";
  let providerId = "";
  let error = "";

  if (creds) {
    const result = await sendViaCloudApi(creds, toPhone, body);
    status = result.status;
    providerId = result.providerId;
    error = result.error;
  } else {
    error = "No WhatsApp provider configured — saved as a simulated (mock) message. Connect the WhatsApp Cloud API in Settings → WhatsApp API to send for real.";
  }

  // A repeated send failure is an early signal the stored credentials went bad
  // — surface it on the config row so the connect panel can show "error".
  if (status === "failed" && creds?.source === "tenant") {
    await db.whatsAppConfig.updateMany({
      where: { propertyId, status: "connected" },
      data: { status: "error", lastError: error.slice(0, 500), lastCheckedAt: new Date() },
    });
  }

  return db.whatsAppMessage.create({
    data: {
      propertyId,
      toPhone,
      templateName,
      body,
      status,
      providerId,
      reservationId: reservationId || null,
      sentAt: status === "sent" || status === "mock" ? new Date() : null,
    },
  });
}

// ── Template customization & automation switches ─────────────────────────
// Tenants can override the copy of the three lifecycle templates and pause
// each automatic flow. Stored on WhatsAppConfig as JSON; missing keys fall
// back to the built-in defaults below, so existing tenants keep their exact
// behavior until they change something.

export const WA_TEMPLATE_KEYS = ["booking_confirmation", "pre_arrival", "post_stay"] as const;
export type WaTemplateName = (typeof WA_TEMPLATE_KEYS)[number];

export const WA_PLACEHOLDERS: Record<WaTemplateName, string[]> = {
  booking_confirmation: ["{hotel}", "{guest}", "{confirmation}", "{room}", "{checkin}", "{nights}", "{amount}"],
  pre_arrival: ["{hotel}", "{guest}", "{confirmation}", "{checkin}"],
  post_stay: ["{hotel}", "{guest}"],
};

export interface WaSettings {
  templates: Partial<Record<WaTemplateName, string>>; // stored overrides ("" = use default)
  automation: Record<WaTemplateName, boolean>; // missing keys default to true
}

export const WA_AUTOMATION_DEFAULT: Record<WaTemplateName, boolean> = {
  booking_confirmation: true,
  pre_arrival: true,
  post_stay: true,
};

/** Load a property's template overrides + automation switches (defaults when no config row). */
export async function getWhatsAppSettings(propertyId: string): Promise<WaSettings> {
  const cfg = await db.whatsAppConfig.findUnique({
    where: { propertyId },
    select: { templatesJson: true, automationJson: true },
  });
  let templates: Partial<Record<WaTemplateName, string>> = {};
  let automation: Partial<Record<WaTemplateName, boolean>> = {};
  try {
    templates = JSON.parse(cfg?.templatesJson ?? "{}") as Partial<Record<WaTemplateName, string>>;
  } catch {
    /* corrupt JSON → defaults */
  }
  try {
    automation = JSON.parse(cfg?.automationJson ?? "{}") as Partial<Record<WaTemplateName, boolean>>;
  } catch {
    /* corrupt JSON → defaults */
  }
  return {
    templates: typeof templates === "object" && templates ? templates : {},
    automation: { ...WA_AUTOMATION_DEFAULT, ...(typeof automation === "object" && automation ? automation : {}) },
  };
}

/** Replace {placeholders} in a stored template body. Unknown placeholders stay untouched. */
export function renderWaTemplate(body: string, vars: Record<string, string | number>): string {
  return body.replace(/\{(\w+)\}/g, (m, key: string) => (key in vars ? String(vars[key]) : m));
}

export interface WaTemplateVars {
  hotel: string;
  guest: string;
  confirmation?: string;
  room?: string;
  checkin?: Date;
  nights?: number;
  amount?: number;
}

function fmtDay(d: Date): string {
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

/**
 * Build the final body for a lifecycle template: the tenant's stored override
 * (placeholders rendered) when customized, otherwise the built-in default copy.
 */
export function buildTemplateBody(name: WaTemplateName, vars: WaTemplateVars, settings?: WaSettings): string {
  const stored = settings?.templates?.[name]?.trim();
  if (stored) {
    return renderWaTemplate(stored, {
      hotel: vars.hotel,
      guest: vars.guest,
      confirmation: vars.confirmation ?? "",
      room: vars.room ?? "",
      checkin: vars.checkin ? fmtDay(vars.checkin) : "",
      nights: vars.nights ?? "",
      amount: vars.amount !== undefined ? `₹${Math.round(vars.amount).toLocaleString("en-IN")}` : "",
    });
  }
  if (name === "booking_confirmation") {
    return bookingConfirmationMsg(vars.hotel, vars.guest, vars.confirmation ?? "", vars.checkin ?? new Date(), vars.room ?? "", vars.nights ?? 1, vars.amount ?? 0);
  }
  if (name === "pre_arrival") {
    return preArrivalMsg(vars.hotel, vars.guest, vars.confirmation ?? "", vars.checkin ?? new Date());
  }
  return postStayMsg(vars.hotel, vars.guest);
}

export function bookingConfirmationMsg(hotelName: string, guestName: string, conf: string, checkIn: Date, roomName: string, nights: number, total: number) {
  return `Hi ${guestName.split(" ")[0]}! Your booking ${conf} at ${hotelName} is confirmed. 🏨\nRoom: ${roomName}\nCheck-in: ${checkIn.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })} (2 PM onwards) · ${nights} night(s)\nAmount: ₹${Math.round(total).toLocaleString("en-IN")}\nWe look forward to hosting you!`;
}

export function preArrivalMsg(hotelName: string, guestName: string, conf: string, checkIn: Date) {
  return `Hi ${guestName.split(" ")[0]}, we look forward to welcoming you to ${hotelName} tomorrow! Your booking ${conf} — check-in from 2 PM. Need an airport pickup or early check-in? Just reply here.`;
}

export function postStayMsg(hotelName: string, guestName: string) {
  return `Thank you for staying with us at ${hotelName}, ${guestName.split(" ")[0]}! We'd love your feedback — rate your stay 1-5 by replying to this message. Hope to see you again soon! ✨`;
}

/**
 * Idempotent pre-arrival campaign runner: finds confirmed arrivals on the
 * given day (default: tomorrow) that have a phone number and have NOT already
 * received a pre_arrival message, sends each one, and returns the tally.
 * Used both by the manual bulk trigger (source "manual") and by the
 * night-audit auto-trigger (source "auto" — honours the tenant's automation
 * switch; when it is off the campaign is skipped entirely).
 */
export async function runPreArrivalCampaign(
  propertyId: string,
  forDay?: Date,
  opts?: { source?: "manual" | "auto" }
) {
  const settings = await getWhatsAppSettings(propertyId);
  if (opts?.source === "auto" && !settings.automation.pre_arrival) {
    return { sent: 0, eligible: 0, skippedNoPhone: 0, skippedAlreadyMessaged: 0, skippedAutomation: 1 };
  }

  const property = await db.property.findUnique({ where: { id: propertyId }, select: { name: true } });
  if (!property) return { sent: 0, eligible: 0, skippedNoPhone: 0, skippedAlreadyMessaged: 0, skippedAutomation: 0 };

  const target = forDay ?? startOfDay(new Date(Date.now() + 86400000));
  const dayStart = startOfDay(target);
  const dayEnd = endOfDay(target);

  const reservations = await db.reservation.findMany({
    where: { propertyId, status: "confirmed", checkIn: { gte: dayStart, lte: dayEnd } },
    include: { guest: { select: { fullName: true, phone: true } } },
    orderBy: { checkIn: "asc" },
  });

  const ids = reservations.map((r) => r.id);
  const already = ids.length
    ? await db.whatsAppMessage.findMany({
        where: { propertyId, templateName: "pre_arrival", reservationId: { in: ids } },
        select: { reservationId: true },
      })
    : [];
  const messaged = new Set(already.map((m) => m.reservationId));

  const eligible = reservations.filter((r) => r.guest.phone.trim().length > 0 && !messaged.has(r.id));
  let sent = 0;
  for (const reservation of eligible) {
    const message = await sendWhatsApp({
      propertyId,
      toPhone: reservation.guest.phone,
      templateName: "pre_arrival",
      body: buildTemplateBody(
        "pre_arrival",
        {
          hotel: property.name,
          guest: reservation.guest.fullName,
          confirmation: reservation.confirmationNumber,
          checkin: reservation.checkIn,
        },
        settings
      ),
      reservationId: reservation.id,
    });
    if (message.status !== "failed") sent++;
  }

  return {
    sent,
    eligible: eligible.length,
    skippedNoPhone: reservations.filter((r) => r.guest.phone.trim().length === 0).length,
    skippedAlreadyMessaged: reservations.length - eligible.length - reservations.filter((r) => r.guest.phone.trim().length === 0).length,
    skippedAutomation: 0,
  };
}
