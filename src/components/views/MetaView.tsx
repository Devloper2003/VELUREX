"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtDateTime } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  BadgeCheck, Check, Copy, ExternalLink, Eye, EyeOff, Facebook, Instagram,
  KeyRound, Loader2, Megaphone, MessageSquare, Pause, Play, PlugZap, RefreshCw,
  Send, ShieldCheck, Users,
} from "lucide-react";

/**
 * Tenant "Meta & Social" console — one connection, three capabilities:
 *   Connect      — Facebook Page (+ optional Instagram business + Ad account)
 *   Leads        — Meta lead-ads responses with a contact/convert pipeline
 *   Messages     — Facebook/Instagram DM inbox with replies
 *   Ad Campaigns — campaigns + live insights synced from the Marketing API
 */

interface MetaConfig {
  appId: string;
  pageId: string;
  instagramId: string;
  adAccountId: string;
  hasToken: boolean;
  tokenHint: string;
  verifyToken: string;
  status: "disconnected" | "connected" | "error";
  lastError: string;
  lastCheckedAt: string | null;
  connectedAt: string | null;
}
interface MetaConfigResp {
  config: MetaConfig;
  provider: "tenant" | "platform" | "none";
  webhookUrl: string;
}
interface MetaLead {
  id: string;
  formName: string;
  name: string;
  email: string;
  phone: string;
  message: string;
  source: string;
  status: string;
  notes: string;
  createdAt: string;
}
interface SocialMessage {
  id: string;
  channel: string;
  direction: string;
  senderName: string;
  text: string;
  status: string;
  threadKey: string;
  createdAt: string;
}
interface MetaCampaign {
  id: string;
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
  syncedAt: string;
}
interface CampaignResp {
  campaigns: MetaCampaign[];
  summary: { total: number; active: number; spend: number; impressions: number; clicks: number; leads: number; reach: number } | null;
}

const inr = (n: number) =>
  `₹${Math.round(n).toLocaleString("en-IN")}`;

const STATUS_STYLES: Record<string, string> = {
  new: "border-brass/40 bg-brass/10 text-brass",
  contacted: "border-sky/40 bg-sky/10 text-sky",
  converted: "border-ok/30 bg-ok/10 text-ok",
  lost: "border-ink/20 bg-ink/5 text-muted-ink",
  ACTIVE: "border-ok/30 bg-ok/10 text-ok",
  PAUSED: "border-brass/40 bg-brass/10 text-brass",
};

function StatusChip({ label, tone }: { label: string; tone: string }) {
  return <span className={cn("badge whitespace-nowrap", STATUS_STYLES[tone] ?? "border-line-strong bg-panel text-muted-ink")}>{label}</span>;
}

export default function MetaView() {
  const { toast } = useToast();

  // Connect
  const [cfg, setCfg] = useState<MetaConfig | null>(null);
  const [provider, setProvider] = useState<string>("none");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [appId, setAppId] = useState("");
  const [pageId, setPageId] = useState("");
  const [instagramId, setInstagramId] = useState("");
  const [adAccountId, setAdAccountId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState<{ ok: boolean; message: string } | null>(null);

  // Leads
  const [leads, setLeads] = useState<MetaLead[]>([]);
  const [leadSummary, setLeadSummary] = useState<{ total: number; new: number; contacted: number; converted: number; lost: number } | null>(null);
  const [syncingLeads, setSyncingLeads] = useState(false);

  // Messages
  const [messages, setMessages] = useState<SocialMessage[]>([]);
  const [replyFor, setReplyFor] = useState<SocialMessage | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  // Campaigns
  const [campaigns, setCampaigns] = useState<MetaCampaign[]>([]);
  const [campaignSummary, setCampaignSummary] = useState<CampaignResp["summary"]>(null);
  const [campaignError, setCampaignError] = useState("");
  const [syncingCampaigns, setSyncingCampaigns] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);

  const [tab, setTab] = useState("connect");
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const loadConfig = useCallback(async () => {
    try {
      const r = await api<MetaConfigResp>("/api/meta/config");
      if (!mounted.current) return;
      setCfg(r.config);
      setProvider(r.provider);
      setWebhookUrl(r.webhookUrl);
      setAppId(r.config.appId);
      setPageId(r.config.pageId);
      setInstagramId(r.config.instagramId);
      setAdAccountId(r.config.adAccountId);
    } catch {
      /* first load on a fresh DB before migration — handled by the empty state */
    }
  }, []);

  const loadLeads = useCallback(async () => {
    try {
      const r = await api<{ leads: MetaLead[]; summary: typeof leadSummary }>("/api/meta/leads");
      if (!mounted.current) return;
      setLeads(r.leads);
      setLeadSummary(r.summary);
    } catch {
      /* ignore */
    }
  }, []);

  const loadMessages = useCallback(async () => {
    try {
      const r = await api<{ messages: SocialMessage[] }>("/api/meta/messages");
      if (!mounted.current) return;
      setMessages(r.messages);
    } catch {
      /* ignore */
    }
  }, []);

  const loadCampaigns = useCallback(async () => {
    setCampaignError("");
    try {
      const r = await api<CampaignResp>("/api/meta/campaigns");
      if (!mounted.current) return;
      setCampaigns(r.campaigns);
      setCampaignSummary(r.summary);
    } catch (e) {
      setCampaignError(e instanceof Error ? e.message : "Could not load campaigns");
    }
  }, []);

  useEffect(() => {
    loadConfig();
    loadLeads();
    loadMessages();
    loadCampaigns();
  }, [loadConfig, loadLeads, loadMessages, loadCampaigns]);

  async function saveConfig() {
    setSaving(true);
    try {
      await api("/api/meta/config", {
        method: "PUT",
        body: JSON.stringify({ appId, pageId, instagramId, adAccountId, accessToken, appSecret }),
      });
      toast({ title: "Meta credentials saved", description: "Run Verify to go live." });
      setAccessToken("");
      setAppSecret("");
      await loadConfig();
    } catch (e) {
      toast({ title: "Save failed", description: e instanceof Error ? e.message : "Unknown error", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function verify() {
    setVerifying(true);
    setVerifyMsg(null);
    try {
      const r = await api<{ ok: boolean; message: string }>("/api/meta/config", {
        method: "POST",
        body: JSON.stringify({ action: "verify" }),
      });
      setVerifyMsg(r);
      toast({ title: r.ok ? "Meta connected" : "Verification failed", description: r.message, variant: r.ok ? "default" : "destructive" });
      await loadConfig();
      if (r.ok) { loadLeads(); loadCampaigns(); }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Verification failed";
      setVerifyMsg({ ok: false, message: msg });
      toast({ title: "Verification failed", description: msg, variant: "destructive" });
    } finally {
      setVerifying(false);
    }
  }

  async function syncLeads() {
    setSyncingLeads(true);
    try {
      const r = await api<{ ok: boolean; saved: number; fetched: number }>("/api/meta/leads", {
        method: "POST",
        body: JSON.stringify({ action: "sync" }),
      });
      toast({ title: "Lead sync complete", description: `${r.fetched} pulled from Meta — ${r.saved} new` });
      await loadLeads();
    } catch (e) {
      toast({ title: "Sync failed", description: e instanceof Error ? e.message : "Unknown error", variant: "destructive" });
    } finally {
      setSyncingLeads(false);
    }
  }

  async function setLeadStatus(lead: MetaLead, status: string) {
    try {
      await api("/api/meta/leads", { method: "PATCH", body: JSON.stringify({ id: lead.id, status }) });
      await loadLeads();
    } catch (e) {
      toast({ title: "Update failed", description: e instanceof Error ? e.message : "Unknown error", variant: "destructive" });
    }
  }

  async function sendReply() {
    if (!replyFor || !replyText.trim()) return;
    setSendingReply(true);
    try {
      await api("/api/meta/messages", {
        method: "POST",
        body: JSON.stringify({ threadKey: replyFor.threadKey, channel: replyFor.channel, text: replyText }),
      });
      toast({ title: "Reply sent", description: `Delivered on ${replyFor.channel === "instagram" ? "Instagram" : "Facebook"}.` });
      setReplyFor(null);
      setReplyText("");
      await loadMessages();
    } catch (e) {
      toast({ title: "Reply failed", description: e instanceof Error ? e.message : "Unknown error", variant: "destructive" });
    } finally {
      setSendingReply(false);
    }
  }

  async function syncCampaigns() {
    setSyncingCampaigns(true);
    setCampaignError("");
    try {
      const r = await api<{ ok: boolean; synced: number }>("/api/meta/campaigns", {
        method: "POST",
        body: JSON.stringify({ action: "sync" }),
      });
      toast({ title: "Campaign sync complete", description: `${r.synced} campaigns synced from Meta` });
      await loadCampaigns();
    } catch (e) {
      setCampaignError(e instanceof Error ? e.message : "Sync failed");
      toast({ title: "Sync failed", description: e instanceof Error ? e.message : "Unknown error", variant: "destructive" });
    } finally {
      setSyncingCampaigns(false);
    }
  }

  async function toggleCampaign(c: MetaCampaign) {
    const to = c.status.toUpperCase() === "ACTIVE" ? "PAUSED" : "ACTIVE";
    setToggling(c.campaignId);
    try {
      await api("/api/meta/campaigns", {
        method: "POST",
        body: JSON.stringify({ action: "set_status", campaignId: c.campaignId, status: to }),
      });
      toast({ title: to === "ACTIVE" ? "Campaign started" : "Campaign paused", description: `${c.name} is now ${to.toLowerCase()} in Meta.` });
      await loadCampaigns();
    } catch (e) {
      toast({ title: "Could not update", description: e instanceof Error ? e.message : "Unknown error", variant: "destructive" });
    } finally {
      setToggling(null);
    }
  }

  const connected = cfg?.status === "connected";

  return (
    <div className="space-y-4 p-4 md:p-6">
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full justify-start overflow-x-auto flex-nowrap h-auto p-1 gap-1">
          <TabsTrigger value="connect" className="gap-1.5 shrink-0"><PlugZap className="h-4 w-4" /> Connect</TabsTrigger>
          <TabsTrigger value="leads" className="gap-1.5 shrink-0"><Users className="h-4 w-4" /> Leads{leadSummary?.new ? ` · ${leadSummary.new}` : ""}</TabsTrigger>
          <TabsTrigger value="messages" className="gap-1.5 shrink-0"><MessageSquare className="h-4 w-4" /> Messages</TabsTrigger>
          <TabsTrigger value="campaigns" className="gap-1.5 shrink-0"><Megaphone className="h-4 w-4" /> Ad Campaigns</TabsTrigger>
        </TabsList>

        {/* ─── Connect ─── */}
        <TabsContent value="connect" className="space-y-4 mt-4">
          <div className="panel p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-pine/10 text-pine flex items-center justify-center shrink-0">
              <Facebook className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-ink text-sm">
                {connected ? "Meta connected" : cfg?.status === "error" ? "Connection error" : "Meta not connected"}
                {provider === "platform" && !connected && <span className="text-muted-ink"> — platform config is active as fallback</span>}
              </p>
              <p className="text-xs text-muted-ink break-words">
                {connected
                  ? `Page ${cfg?.pageId}${cfg?.instagramId ? ` · Instagram ${cfg.instagramId}` : ""}${cfg?.adAccountId ? ` · Ad account act_${cfg.adAccountId}` : ""}`
                  : cfg?.lastError || "Connect a Facebook Page to receive lead ads, manage DMs and run ad campaigns from here."}
              </p>
            </div>
            <StatusChip
              label={connected ? "Connected" : cfg?.status === "error" ? "Error" : "Disconnected"}
              tone={connected ? "ACTIVE" : cfg?.status === "error" ? "lost" : ""}
            />
          </div>

          <div className="panel p-4 space-y-3">
            <p className="text-sm font-medium text-ink">1 · Meta app credentials</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs text-muted-ink">Meta App ID</span>
                <Input value={appId} onChange={(e) => setAppId(e.target.value)} placeholder="1234567890" className="mt-1" />
              </label>
              <label className="block">
                <span className="text-xs text-muted-ink">Facebook Page ID</span>
                <Input value={pageId} onChange={(e) => setPageId(e.target.value)} placeholder="123456789012345" className="mt-1" />
              </label>
              <label className="block">
                <span className="text-xs text-muted-ink">Instagram Business ID (optional)</span>
                <Input value={instagramId} onChange={(e) => setInstagramId(e.target.value)} placeholder="1784xxxxxxxxxxx" className="mt-1" />
              </label>
              <label className="block">
                <span className="text-xs text-muted-ink">Ad Account ID (act_…)</span>
                <Input value={adAccountId} onChange={(e) => setAdAccountId(e.target.value)} placeholder="1234567890" className="mt-1" />
              </label>
              <label className="block relative">
                <span className="text-xs text-muted-ink">Access Token {cfg?.tokenHint ? `(saved: ${cfg.tokenHint})` : ""}</span>
                <Input
                  type={showToken ? "text" : "password"}
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                  placeholder={cfg?.hasToken ? "Saved — paste a new token to replace" : "EAAG… page/system-user token"}
                  className="mt-1 pr-10"
                />
                <button type="button" className="absolute right-2 top-8 text-muted-ink hover:text-ink" onClick={() => setShowToken((s) => !s)} aria-label="Toggle token visibility">
                  {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </label>
              <label className="block">
                <span className="text-xs text-muted-ink">App Secret (for webhook signature checks)</span>
                <Input type="password" value={appSecret} onChange={(e) => setAppSecret(e.target.value)} placeholder={cfg?.appId ? "Saved — paste to replace" : "Optional"} className="mt-1" />
              </label>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button onClick={saveConfig} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />} Save credentials
              </Button>
              <Button variant="outline" onClick={verify} disabled={verifying}>
                {verifying ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />} Verify & go live
              </Button>
            </div>
            {verifyMsg && (
              <p className={cn("text-xs break-words", verifyMsg.ok ? "text-ok" : "text-red-600")}>{verifyMsg.message}</p>
            )}
          </div>

          <div className="panel p-4 space-y-3">
            <p className="text-sm font-medium text-ink">2 · Point the Meta webhook here</p>
            <div className="flex items-center gap-2 flex-wrap">
              <code className="text-xs bg-plaster-deep/60 rounded px-2 py-1.5 break-all flex-1 min-w-0">{webhookUrl}</code>
              <Button variant="outline" size="icon" className="h-8 w-8 shrink-0" aria-label="Copy webhook URL" onClick={() => { navigator.clipboard?.writeText(webhookUrl); toast({ title: "Copied" }); }}>
                <Copy className="h-3.5 w-3.5" />
              </Button>
            </div>
            {cfg?.verifyToken && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-muted-ink shrink-0">Verify token:</span>
                <code className="text-xs bg-plaster-deep/60 rounded px-2 py-1.5 break-all flex-1 min-w-0">{cfg.verifyToken}</code>
                <Button variant="outline" size="icon" className="h-8 w-8 shrink-0" aria-label="Copy verify token" onClick={() => { navigator.clipboard?.writeText(cfg.verifyToken); toast({ title: "Copied" }); }}>
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
            <p className="text-xs text-muted-ink">
              In the Meta App Dashboard → Webhooks, subscribe the <b>Page</b> object with fields <code>leadgen</code>, <code>messages</code>, <code>message_reactions</code> and paste this URL + verify token. Instagram DMs need the Instagram product added too.
            </p>
          </div>
        </TabsContent>

        {/* ─── Leads ─── */}
        <TabsContent value="leads" className="space-y-4 mt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={syncLeads} disabled={syncingLeads}>
              {syncingLeads ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Sync from Meta
            </Button>
            <div className="flex flex-wrap gap-1.5 ml-auto text-xs">
              <span className="badge border-line-strong bg-panel text-muted-ink">Total {leadSummary?.total ?? leads.length}</span>
              <span className="badge border-brass/40 bg-brass/10 text-brass">New {leadSummary?.new ?? 0}</span>
              <span className="badge border-ok/30 bg-ok/10 text-ok">Converted {leadSummary?.converted ?? 0}</span>
            </div>
          </div>

          {leads.length === 0 ? (
            <div className="panel p-8 text-center text-sm text-muted-ink">
              No lead-ads responses yet. Connect Meta, subscribe the <code>leadgen</code> webhook and run a sync — every form response from Facebook/Instagram lands here automatically.
            </div>
          ) : (
            <div className="space-y-2.5">
              {leads.map((l) => (
                <div key={l.id} className="panel p-3.5">
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink truncate">{l.name || "Unnamed lead"}</p>
                      <p className="text-xs text-muted-ink break-all">{[l.phone, l.email].filter(Boolean).join(" · ") || "No contact details returned by Meta"}</p>
                      {l.message && <p className="text-xs text-muted-ink mt-1 break-words">“{l.message}”</p>}
                      <p className="text-[11px] text-muted-ink mt-1">{l.formName || "Lead form"} · {l.source} · {fmtDateTime(l.createdAt)}</p>
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <StatusChip label={l.status} tone={l.status} />
                      <div className="flex gap-1.5">
                        {l.status === "new" && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setLeadStatus(l, "contacted")}><Check className="h-3 w-3" /> Contacted</Button>}
                        {(l.status === "new" || l.status === "contacted") && <Button size="sm" className="h-7 px-2 text-xs" onClick={() => setLeadStatus(l, "converted")}>Convert</Button>}
                        {l.status !== "lost" && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-muted-ink" onClick={() => setLeadStatus(l, "lost")}>Lost</Button>}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ─── Messages ─── */}
        <TabsContent value="messages" className="space-y-4 mt-4">
          {messages.length === 0 ? (
            <div className="panel p-8 text-center text-sm text-muted-ink">
              No Facebook/Instagram messages yet — DMs to your connected Page arrive here in realtime via the webhook.
            </div>
          ) : (
            <div className="space-y-2.5">
              {messages.map((m) => (
                <div key={m.id} className={cn("panel p-3.5", m.direction === "outbound" && "bg-plaster-deep/40")}>
                  <div className="flex items-start gap-2">
                    <div className={cn("h-8 w-8 rounded-full flex items-center justify-center shrink-0", m.channel === "instagram" ? "bg-pink-100 text-pink-600" : "bg-blue-100 text-blue-700")}>
                      {m.channel === "instagram" ? <Instagram className="h-4 w-4" /> : <Facebook className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted-ink">
                        {m.direction === "outbound" ? "You replied" : `From ${m.senderName || m.threadKey}`} · {fmtDateTime(m.createdAt)}
                        {m.status === "failed" && <span className="text-red-600"> · failed</span>}
                      </p>
                      <p className="text-sm text-ink break-words mt-0.5">{m.text}</p>
                    </div>
                    {m.direction === "inbound" && (
                      <Button size="sm" variant="outline" className="h-7 shrink-0 text-xs" onClick={() => { setReplyFor(m); setReplyText(""); }}>
                        <Send className="h-3 w-3" /> Reply
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {replyFor && (
            <div className="panel p-3.5 space-y-2">
              <p className="text-sm font-medium text-ink">
                Reply on {replyFor.channel === "instagram" ? "Instagram" : "Facebook"} · thread {replyFor.threadKey}
              </p>
              <textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="Type your reply — sent through the connected Page…"
                className="w-full rounded-md border border-line bg-panel px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brass/40"
              />
              <div className="flex gap-2 justify-end">
                <Button variant="ghost" size="sm" onClick={() => setReplyFor(null)}>Cancel</Button>
                <Button size="sm" onClick={sendReply} disabled={sendingReply || !replyText.trim()}>
                  {sendingReply ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Send reply
                </Button>
              </div>
            </div>
          )}
        </TabsContent>

        {/* ─── Ad Campaigns ─── */}
        <TabsContent value="campaigns" className="space-y-4 mt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={syncCampaigns} disabled={syncingCampaigns}>
              {syncingCampaigns ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Sync campaigns & insights
            </Button>
            <span className="text-xs text-muted-ink">Live from Meta Marketing API — ad account act_{cfg?.adAccountId || "…"}</span>
          </div>

          {campaignError && <div className="panel p-3 text-xs text-red-600 break-words">{campaignError}</div>}

          {campaignSummary && campaignSummary.total > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {[
                { label: "Campaigns", value: String(campaignSummary.total) },
                { label: "Active", value: String(campaignSummary.active) },
                { label: "Spend", value: inr(campaignSummary.spend) },
                { label: "Impressions", value: campaignSummary.impressions.toLocaleString("en-IN") },
                { label: "Clicks", value: campaignSummary.clicks.toLocaleString("en-IN") },
                { label: "Leads", value: String(campaignSummary.leads) },
              ].map((s) => (
                <div key={s.label} className="panel p-3">
                  <p className="text-[11px] text-muted-ink">{s.label}</p>
                  <p className="text-base font-semibold text-pine mt-0.5">{s.value}</p>
                </div>
              ))}
            </div>
          )}

          {campaigns.length === 0 ? (
            <div className="panel p-8 text-center text-sm text-muted-ink">
              No campaigns synced yet. Save your Ad Account ID in Connect, then sync — every campaign with live spend, impressions, clicks and leads appears here, with one-click start/pause.
            </div>
          ) : (
            <div className="space-y-2.5">
              {campaigns.map((c) => (
                <div key={c.id} className="panel p-3.5">
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-ink truncate">{c.name}</p>
                        <StatusChip label={c.status || "—"} tone={c.status.toUpperCase()} />
                      </div>
                      <p className="text-xs text-muted-ink mt-0.5">
                        {c.objective || "—"} · effective {c.effectiveStatus || "—"} · synced {fmtDateTime(c.syncedAt)}
                      </p>
                      <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-ink mt-1.5">
                        <span>Spend <b className="text-ink">{inr(c.spend)}</b></span>
                        <span>Impr <b className="text-ink">{c.impressions.toLocaleString("en-IN")}</b></span>
                        <span>Clicks <b className="text-ink">{c.clicks.toLocaleString("en-IN")}</b></span>
                        <span>Leads <b className="text-ink">{c.leads}</b></span>
                        <span>Reach <b className="text-ink">{c.reach.toLocaleString("en-IN")}</b></span>
                        {c.dailyBudget > 0 && <span>Daily budget <b className="text-ink">{inr(c.dailyBudget)}</b></span>}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 shrink-0 text-xs"
                      onClick={() => toggleCampaign(c)}
                      disabled={toggling === c.campaignId}
                    >
                      {toggling === c.campaignId ? <Loader2 className="h-3 w-3 animate-spin" /> : c.status.toUpperCase() === "ACTIVE" ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                      {c.status.toUpperCase() === "ACTIVE" ? "Pause" : "Start"}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-ink flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            The token needs ads_management + ads_read for campaign control; lead/message history stays scoped to this property only.
          </p>
        </TabsContent>
      </Tabs>

      <a
        href="https://business.facebook.com/latest/home"
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1.5 text-xs text-brass hover:underline"
      >
        <ExternalLink className="h-3.5 w-3.5" /> Open Meta Business Suite
      </a>
    </div>
  );
}
