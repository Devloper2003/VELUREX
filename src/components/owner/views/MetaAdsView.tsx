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
  BadgeCheck, Eye, EyeOff, Facebook, KeyRound, Loader2, Megaphone, Pause, Play,
  PlugZap, RefreshCw, Users,
} from "lucide-react";

/**
 * Owner console — Meta Ads & Leads.
 * Platform-level connection (Marketing API) for campaign management, plus a
 * cross-tenant lead overview. Every tenant's own leads remain isolated in
 * their dashboard; this aggregates counts only so platform staff can help.
 */

interface PlatformMeta {
  configured: boolean;
  appId: string;
  pageId: string;
  instagramId: string;
  adAccountId: string;
  tokenMasked: string;
  status: string;
  lastCheckedAt: string | null;
}
interface Campaign {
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
interface LeadsResp {
  recent: {
    id: string; propertyName: string; formName: string; name: string; email: string;
    phone: string; message: string; source: string; status: string; createdAt: string;
  }[];
  byProperty: { propertyId: string; propertyName: string; city: string; total: number; newLeads: number }[];
  summary: { allTime: number; new: number; contacted: number; converted: number; lost: number; businessesWithLeads: number };
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

export default function MetaAdsView() {
  const { toast } = useToast();
  const [tab, setTab] = useState("connect");

  const [cfg, setCfg] = useState<PlatformMeta | null>(null);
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

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [campaignSummary, setCampaignSummary] = useState<{ total: number; active: number; spend: number; impressions: number; clicks: number; leads: number; reach: number } | null>(null);
  const [campaignError, setCampaignError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);

  const [leads, setLeads] = useState<LeadsResp | null>(null);
  const [loadingLeads, setLoadingLeads] = useState(true);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const loadConfig = useCallback(async () => {
    try {
      const r = await api<PlatformMeta>("/api/owner/meta");
      if (!mounted.current) return;
      setCfg(r);
      setAppId(r.appId);
      setPageId(r.pageId);
      setInstagramId(r.instagramId);
      setAdAccountId(r.adAccountId);
    } catch { /* ignore */ }
  }, []);

  const loadCampaigns = useCallback(async () => {
    setCampaignError("");
    try {
      const r = await api<{ configured: boolean; campaigns: Campaign[]; summary: typeof campaignSummary; error: string }>("/api/owner/meta/campaigns");
      if (!mounted.current) return;
      setCampaigns(r.campaigns);
      setCampaignSummary(r.summary);
      if (r.error) setCampaignError(r.error);
    } catch (e) {
      setCampaignError(e instanceof Error ? e.message : "Could not load campaigns");
    }
  }, []);

  const loadLeads = useCallback(async () => {
    setLoadingLeads(true);
    try {
      const r = await api<LeadsResp>("/api/owner/meta/leads");
      if (!mounted.current) return;
      setLeads(r);
    } catch { /* ignore */ } finally {
      if (mounted.current) setLoadingLeads(false);
    }
  }, []);

  useEffect(() => { loadConfig(); loadCampaigns(); loadLeads(); }, [loadConfig, loadCampaigns, loadLeads]);

  async function save() {
    setSaving(true);
    try {
      await api("/api/owner/meta", {
        method: "PUT",
        body: JSON.stringify({ appId, pageId, instagramId, adAccountId, accessToken, appSecret }),
      });
      toast({ title: "Platform Meta credentials saved", description: "Run Verify to activate." });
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
      const r = await api<{ ok: boolean; message: string }>("/api/owner/meta", {
        method: "POST",
        body: JSON.stringify({ action: "verify" }),
      });
      setVerifyMsg(r);
      toast({ title: r.ok ? "Meta connected" : "Verification failed", description: r.message, variant: r.ok ? "default" : "destructive" });
      await loadConfig();
      if (r.ok) loadCampaigns();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Verification failed";
      setVerifyMsg({ ok: false, message: msg });
      toast({ title: "Verification failed", description: msg, variant: "destructive" });
    } finally {
      setVerifying(false);
    }
  }

  async function toggleCampaign(c: Campaign) {
    const to = (c.status || "").toUpperCase() === "ACTIVE" ? "PAUSED" : "ACTIVE";
    setToggling(c.campaignId);
    try {
      await api("/api/owner/meta/campaigns", {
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

  return (
    <div className="space-y-4 p-4 md:p-6">
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full justify-start overflow-x-auto flex-nowrap h-auto p-1 gap-1">
          <TabsTrigger value="connect" className="gap-1.5 shrink-0"><PlugZap className="h-4 w-4" /> Connect</TabsTrigger>
          <TabsTrigger value="campaigns" className="gap-1.5 shrink-0"><Megaphone className="h-4 w-4" /> Ad Campaigns</TabsTrigger>
          <TabsTrigger value="leads" className="gap-1.5 shrink-0"><Users className="h-4 w-4" /> Lead Overview</TabsTrigger>
        </TabsList>

        {/* ─── Connect ─── */}
        <TabsContent value="connect" className="space-y-4 mt-4">
          <div className="panel p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-pine/10 text-pine flex items-center justify-center shrink-0">
              <Facebook className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-ink text-sm">
                {cfg?.status === "connected" ? "Platform Meta connected" : cfg?.configured ? "Saved — verify to activate" : "Platform Meta not connected"}
              </p>
              <p className="text-xs text-muted-ink break-words">
                {cfg?.status === "connected"
                  ? `Ad account act_${cfg.adAccountId}${cfg.pageId ? ` · Page ${cfg.pageId}` : ""}`
                  : "Add the platform ad account + a system-user token with ads_management, ads_read, leads_retrieval and pages_messaging to manage campaigns and see leads from here."}
              </p>
            </div>
            <span className={cn("badge shrink-0", cfg?.status === "connected" ? "border-ok/30 bg-ok/10 text-ok" : "border-line-strong bg-panel text-muted-ink")}>
              {cfg?.status === "connected" ? "Connected" : "Disconnected"}
            </span>
          </div>

          <div className="panel p-4 space-y-3">
            <p className="text-sm font-medium text-ink">Platform Meta credentials</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs text-muted-ink">Meta App ID</span>
                <Input value={appId} onChange={(e) => setAppId(e.target.value)} placeholder="1234567890" className="mt-1" />
              </label>
              <label className="block">
                <span className="text-xs text-muted-ink">Ad Account ID (act_…)</span>
                <Input value={adAccountId} onChange={(e) => setAdAccountId(e.target.value)} placeholder="1234567890" className="mt-1" />
              </label>
              <label className="block">
                <span className="text-xs text-muted-ink">Facebook Page ID (optional)</span>
                <Input value={pageId} onChange={(e) => setPageId(e.target.value)} placeholder="123456789012345" className="mt-1" />
              </label>
              <label className="block">
                <span className="text-xs text-muted-ink">Instagram Business ID (optional)</span>
                <Input value={instagramId} onChange={(e) => setInstagramId(e.target.value)} placeholder="1784xxxxxxxxxxx" className="mt-1" />
              </label>
              <label className="block relative">
                <span className="text-xs text-muted-ink">Access Token {cfg?.tokenMasked ? `(saved: ${cfg.tokenMasked})` : ""}</span>
                <Input type={showToken ? "text" : "password"} value={accessToken} onChange={(e) => setAccessToken(e.target.value)} placeholder={cfg?.tokenMasked ? "Saved — paste a new token to replace" : "EAAG…"} className="mt-1 pr-10" />
                <button type="button" className="absolute right-2 top-8 text-muted-ink hover:text-ink" onClick={() => setShowToken((s) => !s)} aria-label="Toggle token visibility">
                  {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </label>
              <label className="block">
                <span className="text-xs text-muted-ink">App Secret (optional)</span>
                <Input type="password" value={appSecret} onChange={(e) => setAppSecret(e.target.value)} placeholder="For webhook signature checks" className="mt-1" />
              </label>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button onClick={save} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />} Save
              </Button>
              <Button variant="outline" onClick={verify} disabled={verifying}>
                {verifying ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />} Verify & go live
              </Button>
            </div>
            {verifyMsg && <p className={cn("text-xs break-words", verifyMsg.ok ? "text-ok" : "text-red-600")}>{verifyMsg.message}</p>}
          </div>
        </TabsContent>

        {/* ─── Ad Campaigns ─── */}
        <TabsContent value="campaigns" className="space-y-4 mt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={loadCampaigns} disabled={syncing || !cfg?.configured}>
              {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Refresh live insights
            </Button>
            <span className="text-xs text-muted-ink">Fetched live from the Meta Marketing API — what Ads Manager shows is what you see.</span>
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

          {!cfg?.configured ? (
            <div className="panel p-8 text-center text-sm text-muted-ink">Connect the platform Meta account first (Connect tab).</div>
          ) : campaigns.length === 0 && !campaignError ? (
            <div className="panel p-8 text-center text-sm text-muted-ink">No campaigns found on this ad account yet.</div>
          ) : (
            <div className="space-y-2.5">
              {campaigns.map((c) => (
                <div key={c.campaignId} className="panel p-3.5">
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-ink truncate">{c.name}</p>
                        <span className={cn("badge text-[10px]", (c.status || "").toUpperCase() === "ACTIVE" ? "border-ok/30 bg-ok/10 text-ok" : "border-brass/40 bg-brass/10 text-brass")}>{c.status || "—"}</span>
                      </div>
                      <p className="text-xs text-muted-ink mt-0.5">{c.objective || "—"} · effective {c.effectiveStatus || "—"}</p>
                      <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-ink mt-1.5">
                        <span>Spend <b className="text-ink">{inr(c.spend)}</b></span>
                        <span>Impr <b className="text-ink">{c.impressions.toLocaleString("en-IN")}</b></span>
                        <span>Clicks <b className="text-ink">{c.clicks.toLocaleString("en-IN")}</b></span>
                        <span>Leads <b className="text-ink">{c.leads}</b></span>
                        <span>Reach <b className="text-ink">{c.reach.toLocaleString("en-IN")}</b></span>
                      </div>
                    </div>
                    <Button size="sm" variant="outline" className="h-7 shrink-0 text-xs" onClick={() => toggleCampaign(c)} disabled={toggling === c.campaignId}>
                      {toggling === c.campaignId ? <Loader2 className="h-3 w-3 animate-spin" /> : (c.status || "").toUpperCase() === "ACTIVE" ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                      {(c.status || "").toUpperCase() === "ACTIVE" ? "Pause" : "Start"}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ─── Lead Overview ─── */}
        <TabsContent value="leads" className="space-y-4 mt-4">
          {loadingLeads ? (
            <div className="p-8 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-brass" /></div>
          ) : (
            <>
              {leads?.summary && (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  {[
                    { label: "Total leads", value: String(leads.summary.allTime) },
                    { label: "New", value: String(leads.summary.new) },
                    { label: "Contacted", value: String(leads.summary.contacted) },
                    { label: "Converted", value: String(leads.summary.converted) },
                    { label: "Lost", value: String(leads.summary.lost) },
                    { label: "Businesses", value: String(leads.summary.businessesWithLeads) },
                  ].map((s) => (
                    <div key={s.label} className="panel p-3">
                      <p className="text-[11px] text-muted-ink">{s.label}</p>
                      <p className="text-base font-semibold text-pine mt-0.5">{s.value}</p>
                    </div>
                  ))}
                </div>
              )}

              {leads?.byProperty.length ? (
                <div className="panel p-4">
                  <p className="text-sm font-medium text-ink">Leads by business</p>
                  <div className="mt-3 space-y-1.5">
                    {leads.byProperty.map((b) => (
                      <div key={b.propertyId} className="flex items-center gap-3 text-sm">
                        <span className="min-w-0 flex-1 truncate text-ink">{b.propertyName}{b.city ? ` · ${b.city}` : ""}</span>
                        {b.newLeads > 0 && <span className="badge border-brass/40 bg-brass/10 text-brass text-[10px]">{b.newLeads} new</span>}
                        <span className="text-muted-ink text-xs shrink-0">{b.total} total</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="panel p-8 text-center text-sm text-muted-ink">No tenant has connected Meta lead ads yet.</div>
              )}

              {leads?.recent.length ? (
                <div className="panel p-4">
                  <p className="text-sm font-medium text-ink">Latest lead responses</p>
                  <div className="mt-3 space-y-2 max-h-[420px] overflow-y-auto pr-1">
                    {leads.recent.map((l) => (
                      <div key={l.id} className="rounded-md border border-line px-3 py-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm text-ink font-medium truncate">{l.name || "Unnamed lead"}</p>
                          <span className="text-[11px] text-muted-ink">{l.propertyName}</span>
                          <span className="text-[11px] text-muted-ink ml-auto">{fmtDateTime(l.createdAt)}</span>
                        </div>
                        <p className="text-xs text-muted-ink break-all">{[l.phone, l.email].filter(Boolean).join(" · ") || "No contact details"}</p>
                        {l.message && <p className="text-xs text-muted-ink mt-1 break-words">“{l.message}”</p>}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
