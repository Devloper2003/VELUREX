import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { decryptJSON } from "@/lib/crypto";
import { ingestMetaWebhook, loadMetaWebhookRouting, verifyHubSignature } from "@/lib/meta";

/**
 * Meta webhook (public):
 *   GET  — subscription handshake; echoes hub.challenge when hub.verify_token
 *          matches any tenant's saved Meta verify token or the META_VERIFY_TOKEN env.
 *   POST — Facebook/Instagram messaging + leadgen events routed to the tenant
 *          matched by page id / instagram id. Signature-checked with the tenant's
 *          app secret when one is stored. Always 200 — Meta retries on failures.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const mode = sp.get("hub.mode");
  const token = sp.get("hub.verify_token") ?? "";
  const challenge = sp.get("hub.challenge") ?? "";

  if (mode !== "subscribe" || !token) {
    return new NextResponse("Bad request", { status: 400 });
  }

  const envToken = process.env.META_VERIFY_TOKEN ?? "";
  let matched = envToken !== "" && token === envToken;
  if (!matched) {
    const cfg = await db.metaIntegration.findFirst({ where: { verifyToken: token }, select: { id: true } });
    matched = Boolean(cfg);
  }
  if (!matched) return new NextResponse("Forbidden", { status: 403 });
  return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.text();
    const body = JSON.parse(raw || "{}") as Record<string, unknown>;
    const routing = await loadMetaWebhookRouting();

    // Signature check against the routed tenant's app secret (first match wins).
    const signature = req.headers.get("x-hub-signature-256");
    const entryId = String((body?.entry as Record<string, unknown>[] | undefined)?.[0]?.id ?? "");
    const propertyId = routing.pageIds.get(entryId) ?? routing.instagramIds.get(entryId);
    let appSecret = process.env.META_APP_SECRET ?? "";
    if (propertyId) {
      const cfg = await db.metaIntegration.findUnique({ where: { propertyId } });
      const stored = cfg?.appSecretEnc ? decryptJSON<{ v?: string }>(cfg.appSecretEnc).v ?? "" : "";
      if (stored) appSecret = stored;
    }
    if (appSecret && !verifyHubSignature(raw, signature, appSecret)) {
      return new NextResponse("Forbidden", { status: 403 });
    }

    await ingestMetaWebhook(body, routing);
  } catch (e) {
    console.error("[meta-webhook]", e);
  }
  return NextResponse.json({ received: true });
}
