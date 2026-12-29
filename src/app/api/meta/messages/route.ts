import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { logActivity } from "@/lib/business";
import { getMetaCreds, sendSocialReply } from "@/lib/meta";

/**
 * Facebook / Instagram DM conversations:
 *   GET  — inbound + outbound messages (newest 300) with per-thread grouping key
 *   POST — reply: { threadKey, channel, text } sends through the Page send API
 *          and logs the outbound message.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin", "front_desk"]);
  if ("error" in auth) return auth.error;
  const { propertyId } = auth.session;

  const messages = await db.socialMessage.findMany({
    where: { propertyId },
    orderBy: { createdAt: "desc" },
    take: 300,
  });

  const threads = new Map<string, { threadKey: string; channel: string; lastText: string; lastAt: string; inboundCount: number }>();
  for (const m of messages) {
    const t = threads.get(m.threadKey);
    if (!t) {
      threads.set(m.threadKey, { threadKey: m.threadKey, channel: m.channel, lastText: m.text, lastAt: m.createdAt.toISOString(), inboundCount: m.direction === "inbound" ? 1 : 0 });
    } else if (m.direction === "inbound") {
      t.inboundCount++;
    }
  }

  return NextResponse.json({
    messages,
    threads: [...threads.values()].slice(0, 50),
    unreadThreads: [...threads.values()].filter((t) => t.inboundCount > 0 && messages.find((m) => m.threadKey === t.threadKey && m.direction === "inbound")).length,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["hotel_admin", "front_desk"]);
  if ("error" in auth) return auth.error;
  const { propertyId, sub, name: staffName } = auth.session;

  const body = await req.json().catch(() => ({}));
  const threadKey = String(body.threadKey ?? "");
  const channel = String(body.channel ?? "facebook") === "instagram" ? "instagram" : "facebook";
  const text = String(body.text ?? "").trim();
  if (!threadKey || !text) {
    return NextResponse.json({ error: "threadKey and text are required" }, { status: 400 });
  }

  const creds = await getMetaCreds(propertyId);
  if (!creds) {
    return NextResponse.json({ error: "Connect Meta first (Connect tab) to reply." }, { status: 400 });
  }

  const result = await sendSocialReply(creds, threadKey, text, channel);

  const outbound = await db.socialMessage.create({
    data: {
      propertyId,
      channel,
      direction: "outbound",
      externalId: result.providerId,
      senderId: channel === "instagram" ? creds.instagramId : creds.pageId,
      senderName: "Property",
      text: text.slice(0, 2000),
      status: result.ok ? "sent" : "failed",
      threadKey,
    },
  });

  await logActivity({
    propertyId,
    staffId: sub,
    staffName,
    action: result.ok ? "META_MESSAGE_SENT" : "META_MESSAGE_FAILED",
    entity: "social_message",
    entityId: outbound.id,
    details: result.ok ? `${channel} reply sent` : result.error,
  });

  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, message: outbound });
}
