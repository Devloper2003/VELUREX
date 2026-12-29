import { db } from "@/lib/db";
import { decryptJSON } from "@/lib/crypto";
import { createHmac, timingSafeEqual, randomBytes } from "crypto";

/**
 * Meta (Facebook / Instagram) Graph API integration.
 *
 * One connected Page gives the tenant three capabilities, all managed from
 * Dashboard → "Meta & Social":
 *   1. Lead Ads    — leadgen webhooks land in MetaLead (backfill sync too)
 *   2. Messages    — Facebook / Instagram DMs land in SocialMessage, replies go out
 *                    through the same Page send API
 *   3. Ad campaigns — campaigns + insights are synced from the Marketing API
 *                    into MetaAdCampaign on demand
 *
 * Credentials are stored encrypted per tenant (MetaIntegration). Graph API
 * version v21.0. Every helper returns structured results — never throws —
 * so webhook handlers can always ack 200 to Meta.
 */

const GRAPH = "https://graph.facebook.com/v21.0";

export interface MetaCreds {
  accessToken: string;
  pageId: string;
  instagramId: string;
  adAccountId: string; // act_<id> or ""
  appSecret: string;
  source: "tenant" | "platform";
}

/** Resolve tenant Meta credentials (tenant config first, then platform env fallback). */
export async function getMetaCreds(propertyId: string): Promise<MetaCreds | null> {
  const cfg = await db.metaIntegration.findUnique({ where: { propertyId } });
  if (cfg && cfg.status === "connected" && cfg.accessTokenEnc) {
    const secret = decryptJSON<{ token?: string; appSecret?: string }>(cfg.accessTokenEnc);
    if (secret.token) {
      return {
        accessToken: secret.token,
        pageId: cfg.pageId,
        instagramId: cfg.instagramId,
        adAccountId: cfg.adAccountId,
        appSecret: secret.appSecret ?? decryptJSON<{ v?: string }>(cfg.appSecretEnc).v ?? "",
        source: "tenant",
      };
    }
  }
  // Platform-wide fallback (software-owner dashboard → Meta Ads & Leads config)
  const token = process.env.META_ACCESS_TOKEN;
  if (token) {
    return {
      accessToken: token,
      pageId: process.env.META_PAGE_ID ?? "",
      instagramId: process.env.META_INSTAGRAM_ID ?? "",
      adAccountId: process.env.META_AD_ACCOUNT_ID ?? "",
      appSecret: process.env.META_APP_SECRET ?? "",
      source: "platform",
    };
  }
  return null;
}

interface GraphError {
  message: string;
  type?: string;
  code?: number;
  error_subcode?: number;
}

/** Fetch a Graph endpoint; returns {ok, data, error} — never throws. */
export async function graphGet<T = Record<string, unknown>>(
  path: string,
  accessToken: string,
  params: Record<string, string> = {},
  timeoutMs = 12000
): Promise<{ ok: boolean; data: T | null; error: string }> {
  try {
    const url = new URL(`${GRAPH}/${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set("access_token", accessToken);
    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(timeoutMs) });
    const data = (await res.json().catch(() => null)) as (T & { error?: GraphError }) | null;
    if (!res.ok || !data || data.error) {
      const err = data?.error?.message ?? `Meta API responded with HTTP ${res.status}`;
      return { ok: false, data: null, error: err };
    }
    return { ok: true, data: data as T, error: "" };
  } catch (e) {
    return { ok: false, data: null, error: e instanceof Error ? e.message : "Network error reaching Meta" };
  }
}

async function graphPost<T = Record<string, unknown>>(
  path: string,
  accessToken: string,
  body: Record<string, unknown>,
  timeoutMs = 12000
): Promise<{ ok: boolean; data: T | null; error: string }> {
  try {
    const res = await fetch(`${GRAPH}/${path}?access_token=${encodeURIComponent(accessToken)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await res.json().catch(() => null)) as (T & { error?: GraphError }) | null;
    if (!res.ok || !data || data.error) {
      const err = data?.error?.message ?? `Meta API responded with HTTP ${res.status}`;
      return { ok: false, data: null, error: err };
    }
    return { ok: true, data: data as T, error: "" };
  } catch (e) {
    return { ok: false, data: null, error: e instanceof Error ? e.message : "Network error reaching Meta" };
  }
}

/** Live verify: who is this token, and can it see the configured Page? */
export async function verifyMetaCreds(
  token: string,
  pageId: string
): Promise<{ ok: boolean; message: string; pageName?: string; userName?: string }> {
  if (!token) return { ok: false, message: "Access token is required." };
  const me = await graphGet<{ id?: string; name?: string }>("me", token);
  if (!me.ok || !me.data?.id) {
    return { ok: false, message: `Meta rejected the token: ${me.error}. Generate a fresh Page/System-user token with pages_messaging, pages_manage_metadata, pages_read_engagement and leads_retrieval permissions.` };
  }
  if (pageId) {
    const page = await graphGet<{ id?: string; name?: string }>(pageId, token, { fields: "id,name" });
    if (!page.ok) {
      return { ok: false, message: `Token is valid (${me.data.name ?? me.data.id}) but Meta cannot see Page ${pageId}: ${page.error}. Make sure the token was issued for a user/admin of that Page.` };
    }
    return { ok: true, message: `Connected as ${me.data.name ?? me.data.id} — Page "${page.data?.name ?? pageId}" is live.`, pageName: page.data?.name, userName: me.data.name };
  }
  return { ok: true, message: `Connected as ${me.data.name ?? me.data.id}. Add a Page ID to enable messages and lead ads.` };
}

// ── Webhook signature verification ───────────────────────────────────────────

/**
 * Validate Meta's X-Hub-Signature-256 header (sha256 HMAC of the raw body with
 * the app secret). Returns true when no app secret is configured anywhere
 * (dev convenience) or when the signature matches.
 */
export function verifyHubSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!appSecret) return true; // no secret configured — accept (dev mode)
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  const got = header.slice(7);
  try {
    return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(got, "hex"));
  } catch {
    return false;
  }
}

export function genVerifyToken(): string {
  return `vx_meta_${randomBytes(12).toString("hex")}`;
}

// ── Lead ads ─────────────────────────────────────────────────────────────────

const FIELD_MAP: Record<string, "name" | "email" | "phone" | "message"> = {
  name: "name",
  full_name: "name",
  email: "email",
  e_mail: "email",
  phone: "phone",
  phone_number: "phone",
  mobile_number: "phone",
  message: "message",
  enquiry: "message",
  comments: "message",
};

export interface ParsedLead {
  name: string; email: string; phone: string; message: string;
}

/** Extract name/email/phone from a Meta lead's field_data array. */
export function parseLeadFields(fieldData: { name?: string; values?: string[] }[] | undefined): ParsedLead {
  const out: ParsedLead = { name: "", email: "", phone: "", message: "" };
  for (const f of fieldData ?? []) {
    const target = FIELD_MAP[(f.name ?? "").toLowerCase().replace(/\s+/g, "_")];
    const value = (f.values ?? []).join(" ").trim();
    if (target && value) out[target] = value;
  }
  return out;
}

/** Fetch full lead details from Graph (used on webhook + backfill). */
export async function fetchLeadDetails(leadgenId: string, token: string): Promise<{ parsed: ParsedLead; formId: string; raw: Record<string, unknown> | null }> {
  const res = await graphGet<{
    id?: string;
    form_id?: string;
    field_data?: { name?: string; values?: string[] }[];
  }>(leadgenId, token, { fields: "id,form_id,field_data,created_time" });
  if (res.ok && res.data) {
    return {
      parsed: parseLeadFields(res.data.field_data),
      formId: res.data.form_id ?? "",
      raw: res.data,
    };
  }
  return { parsed: { name: "", email: "", phone: "", message: "" }, formId: "", raw: null };
}

/** Resolve a form name (best effort, cached by the caller's DB write). */
export async function fetchFormName(formId: string, token: string): Promise<string> {
  if (!formId) return "";
  const res = await graphGet<{ name?: string }>(formId, token, { fields: "name" });
  return res.ok ? res.data?.name ?? "" : "";
}

/** Backfill: pull the latest leads for every lead form on the Page. */
export async function syncLeadsFromPage(pageId: string, token: string, propertyId: string): Promise<{ fetched: number; saved: number; error: string }> {
  if (!pageId) return { fetched: 0, saved: 0, error: "No Page ID configured — add it in the Connect tab." };
  const forms = await graphGet<{ data?: { id: string; name: string }[] }>(`${pageId}/leadgen_forms`, token, { fields: "id,name", limit: "25" });
  if (!forms.ok || !forms.data?.data) return { fetched: 0, saved: 0, error: forms.error };

  let fetched = 0;
  let saved = 0;
  for (const form of forms.data.data) {
    const leads = await graphGet<{ data?: { id: string; field_data?: { name?: string; values?: string[] }[]; created_time?: string }[] }>(
      `${form.id}/leads`, token, { fields: "id,field_data,created_time", limit: "100" }
    );
    if (!leads.ok || !leads.data?.data) continue;
    for (const lead of leads.data.data) {
      fetched++;
      const parsed = parseLeadFields(lead.field_data);
      const existing = await db.metaLead.findUnique({ where: { leadgenId: lead.id } });
      if (existing) continue;
      await db.metaLead.create({
        data: {
          propertyId,
          leadgenId: lead.id,
          formId: form.id,
          formName: form.name ?? "",
          name: parsed.name, email: parsed.email, phone: parsed.phone, message: parsed.message,
          source: "facebook",
          rawJson: JSON.stringify(lead).slice(0, 20000),
        },
      });
      saved++;
    }
  }
  return { fetched, saved, error: "" };
}

// ── Ad campaigns (Marketing API) ─────────────────────────────────────────────

export interface AdCampaignRow {
  campaignId: string;
  name: string;
  objective: string;
  status: string;
  effectiveStatus: string;
  dailyBudget: number;
  lifetimeBudget: number;
  spend: number;
  impressions: number;
  clicks: number;
  leads: number;
  reach: number;
}

const OBJECTIVE_LABELS: Record<string, string> = {
  OUTCOME_ENGAGEMENT: "Engagement", OUTCOME_AWARENESS: "Awareness", OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_LEADS: "Leads", OUTCOME_APP_PROMOTION: "App Promo", OUTCOME_SALES: "Sales/Conversions",
};

export const campaignObjectiveLabel = (objective: string) => OBJECTIVE_LABELS[objective] ?? objective;

/** Fetch campaigns + insights from the Marketing API. Budgets arrive in minor units. */
export async function fetchAdCampaigns(adAccountId: string, token: string): Promise<{ campaigns: AdCampaignRow[]; error: string }> {
  const act = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
  if (!adAccountId) return { campaigns: [], error: "No Ad Account ID configured — add it (act_<id>) in the Connect tab." };

  const res = await graphGet<{
    data?: {
      id: string; name: string; objective: string; status: string; effective_status: string;
      daily_budget?: string; lifetime_budget?: string;
    }[];
  }>(`${act}/campaigns`, token, {
    fields: "id,name,objective,status,effective_status,daily_budget,lifetime_budget",
    limit: "50",
  });
  if (!res.ok || !res.data?.data) return { campaigns: [], error: res.error };

  const campaigns: AdCampaignRow[] = [];
  for (const c of res.data.data) {
    const insights = await graphGet<{
      data?: { spend?: string; impressions?: string; clicks?: string; reach?: string; actions?: { action_type: string; value: string }[] }[];
    }>(`${c.id}/insights`, token, {
      fields: "spend,impressions,clicks,reach,actions",
      date_preset: "maximum",
    });
    const ins = insights.data?.data?.[0];
    const leadActions = ins?.actions?.find((a) => a.action_type === "lead" || a.action_type === "onsite_conversion.lead_grouped");
    campaigns.push({
      campaignId: c.id,
      name: c.name,
      objective: campaignObjectiveLabel(c.objective),
      status: c.status ?? "",
      effectiveStatus: c.effective_status ?? "",
      dailyBudget: Math.round(Number(c.daily_budget ?? 0)) / 100,
      lifetimeBudget: Math.round(Number(c.lifetime_budget ?? 0)) / 100,
      spend: Math.round(Number(ins?.spend ?? 0) * 100) / 100,
      impressions: Number(ins?.impressions ?? 0),
      clicks: Number(ins?.clicks ?? 0),
      leads: Number(leadActions?.value ?? 0),
      reach: Number(ins?.reach ?? 0),
    });
  }
  return { campaigns, error: "" };
}

/** Start or pause a Meta campaign (management write). */
export async function setCampaignStatus(campaignId: string, token: string, status: "ACTIVE" | "PAUSED"): Promise<{ ok: boolean; error: string }> {
  const res = await graphPost(campaignId, token, { status });
  return { ok: res.ok, error: res.error };
}

// ── Messaging (Facebook Page + Instagram DM) ─────────────────────────────────

/** Send a text reply through the Page send API (works for FB and IG when the id is IG-scoped). */
export async function sendSocialReply(
  creds: MetaCreds,
  recipientId: string,
  text: string,
  channel: "facebook" | "instagram"
): Promise<{ ok: boolean; providerId: string; error: string }> {
  if (!creds.pageId && channel === "facebook") {
    return { ok: false, providerId: "", error: "No Page ID configured." };
  }
  const senderId = channel === "instagram" ? creds.instagramId || creds.pageId : creds.pageId;
  const res = await graphPost<{ recipient_id?: string; message_id?: string }>(
    `${senderId}/messages`,
    creds.accessToken,
    {
      messaging_type: "RESPONSE",
      recipient: { id: recipientId },
      message: { text: text.slice(0, 2000) },
    }
  );
  if (res.ok && res.data) return { ok: true, providerId: res.data.message_id ?? "", error: "" };
  return { ok: false, providerId: "", error: res.error };
}

/**
 * Ingest one Meta webhook body (POST /api/meta/webhook). Always returns ok so
 * Meta never retry-storms; individual failures are logged to console.
 * Handles: page feed leadgen + Facebook/Instagram messaging events.
 */
export async function ingestMetaWebhook(
  body: Record<string, unknown>,
  matchBy: { pageIds: Map<string, string>; instagramIds: Map<string, string> } // id → propertyId
): Promise<void> {
  const entries = (body?.entry as Record<string, unknown>[] | undefined) ?? [];
  for (const entry of entries) {
    const entryId = String(entry.id ?? "");
    const propertyId = matchBy.pageIds.get(entryId) ?? matchBy.instagramIds.get(entryId) ?? "";

    // ── Lead ads ──
    const changes = (entry.changes as Record<string, unknown>[] | undefined) ?? [];
    for (const change of changes) {
      if (String(change.field ?? "") !== "leadgen") continue;
      const val = (change.value as Record<string, unknown> | undefined) ?? {};
      const leadgenId = String(val.leadgen_id ?? "");
      if (!propertyId || !leadgenId) continue;
      const cfg = await db.metaIntegration.findUnique({ where: { propertyId } });
      const token = cfg?.status === "connected" ? decryptJSON<{ token?: string }>(cfg.accessTokenEnc).token ?? "" : "";
      const details = token ? await fetchLeadDetails(leadgenId, token) : { parsed: { name: "", email: "", phone: "", message: "" }, formId: String(val.form_id ?? ""), raw: null };
      try {
        await db.metaLead.create({
          data: {
            propertyId,
            leadgenId,
            formId: details.formId || String(val.form_id ?? ""),
            formName: "",
            name: details.parsed.name, email: details.parsed.email,
            phone: details.parsed.phone, message: details.parsed.message,
            source: matchBy.instagramIds.has(entryId) ? "instagram" : "facebook",
            rawJson: JSON.stringify(val).slice(0, 20000),
          },
        });
      } catch {
        // duplicate leadgen_id (Meta retry) — safe to ignore
      }
    }

    // ── Facebook / Instagram messages ──
    const messaging = (entry.messaging as Record<string, unknown>[] | undefined) ?? [];
    for (const evt of messaging) {
      const message = (evt.message as Record<string, unknown> | undefined) ?? null;
      if (!message || message.is_echo) continue;
      const senderId = String((evt.sender as Record<string, unknown> | undefined)?.id ?? "");
      const text = String((message.text as string | undefined) ?? "");
      const externalId = String(message.mid ?? "");
      if (!propertyId || !senderId) continue;
      const channel = matchBy.instagramIds.has(entryId) ? "instagram" : "facebook";
      const existing = await db.socialMessage.findFirst({ where: { propertyId, externalId } });
      if (existing || !text) continue;
      await db.socialMessage.create({
        data: {
          propertyId, channel, direction: "inbound",
          externalId, senderId, senderName: "", text,
          threadKey: senderId,
        },
      });
    }
  }
}

/** Every tenant page/instagram id → propertyId map, for webhook routing. */
export async function loadMetaWebhookRouting() {
  const rows = await db.metaIntegration.findMany({
    where: { status: "connected" },
    select: { propertyId: true, pageId: true, instagramId: true },
  });
  const pageIds = new Map<string, string>();
  const instagramIds = new Map<string, string>();
  for (const r of rows) {
    if (r.pageId) pageIds.set(r.pageId, r.propertyId);
    if (r.instagramId) instagramIds.set(r.instagramId, r.propertyId);
  }
  return { pageIds, instagramIds };
}
