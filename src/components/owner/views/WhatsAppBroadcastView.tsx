"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtDateTime } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Building2, CheckCircle2, CircleDashed, Loader2, MessageCircle, Search, Send, XCircle,
} from "lucide-react";

/**
 * Owner console — WhatsApp Broadcast.
 * The platform WhatsApp Cloud API (configured in Platform Settings) powers this
 * broadcast console: the software owner writes once and messages every hotel
 * owner (business contact) or any custom number. Hotel tenants, in turn, use
 * their own dashboards to message their guests — the two scopes never mix.
 */

interface Recipient {
  businessId: string;
  businessName: string;
  city: string;
  phone: string;
  name: string;
  email: string;
  subscriptionStatus: string;
  fromAdminAccount: boolean;
}
interface HistoryRow {
  id: string;
  businessName: string;
  toPhone: string;
  toName: string;
  body: string;
  status: string;
  error: string;
  sentBy: string;
  createdAt: string;
}
interface BroadcastResp {
  canSend: boolean;
  displayPhone: string;
  tokenMasked: string;
  recipients: Recipient[];
  history: HistoryRow[];
}

export default function WhatsAppBroadcastView() {
  const { toast } = useToast();
  const [data, setData] = useState<BroadcastResp | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [body, setBody] = useState("");
  const [customPhone, setCustomPhone] = useState("");
  const [customName, setCustomName] = useState("");
  const [query, setQuery] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api<BroadcastResp>("/api/owner/whatsapp/broadcast");
      if (!mounted.current) return;
      setData(r);
    } catch (e) {
      toast({ title: "Load failed", description: e instanceof Error ? e.message : "Unknown error", variant: "destructive" });
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const recipients = (data?.recipients ?? []).filter(
    (r) =>
      !query ||
      r.businessName.toLowerCase().includes(query.toLowerCase()) ||
      r.phone.includes(query) ||
      r.city.toLowerCase().includes(query.toLowerCase())
  );
  const sendable = recipients.filter((r) => r.phone);

  function toggle(businessId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(businessId)) next.delete(businessId);
      else next.add(businessId);
      return next;
    });
  }

  function selectAllSendable() {
    setSelected(new Set(sendable.map((r) => r.businessId)));
  }

  async function send() {
    if (!data) return;
    const picked = data.recipients.filter((r) => selected.has(r.businessId));
    const list = picked.map((r) => ({ phone: r.phone, name: r.name, businessId: r.businessId, businessName: r.businessName }));
    if (customPhone.trim()) {
      list.push({ phone: customPhone.trim(), name: customName.trim() || "Custom recipient", businessId: "", businessName: "Custom" });
    }
    if (!list.length) {
      toast({ title: "Pick recipients", description: "Select at least one business or enter a custom number.", variant: "destructive" });
      return;
    }
    if (!body.trim()) {
      toast({ title: "Write a message", description: "The message body cannot be empty.", variant: "destructive" });
      return;
    }
    setSending(true);
    try {
      const r = await api<{ ok: boolean; sent: number; failed: number }>("/api/owner/whatsapp/broadcast", {
        method: "POST",
        body: JSON.stringify({ body, recipients: list }),
      });
      toast({ title: "Broadcast complete", description: `${r.sent} delivered · ${r.failed} failed` });
      setBody("");
      setCustomPhone("");
      setCustomName("");
      setSelected(new Set());
      await load();
    } catch (e) {
      toast({ title: "Broadcast failed", description: e instanceof Error ? e.message : "Unknown error", variant: "destructive" });
    } finally {
      setSending(false);
    }
  }

  if (loading) {
    return <div className="p-8 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-brass" /></div>;
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      {!data?.canSend && (
        <div className="panel p-4 text-sm text-brass border-brass/40">
          The platform WhatsApp Cloud API is not connected yet — set it up under <b>Platform Settings → Integrations → WhatsApp API</b>. Until then this console cannot send.
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-5">
        {/* Recipients */}
        <div className="panel p-4 lg:col-span-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium text-ink">Hotel owners & businesses</p>
            <span className="badge border-line-strong bg-panel text-muted-ink">{sendable.length} reachable</span>
            <Button size="sm" variant="ghost" className="h-7 text-xs ml-auto" onClick={selectAllSendable}>Select all</Button>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setSelected(new Set())}>Clear</Button>
          </div>
          <div className="relative mt-2.5">
            <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-ink" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search business, city or phone…" className="pl-8" />
          </div>
          <div className="mt-3 space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
            {recipients.length === 0 && <p className="text-xs text-muted-ink py-6 text-center">No businesses match the search.</p>}
            {recipients.map((r) => (
              <button
                key={r.businessId}
                onClick={() => toggle(r.businessId)}
                className={cn(
                  "w-full text-left flex items-center gap-2.5 rounded-md border px-3 py-2 transition",
                  selected.has(r.businessId) ? "border-brass/60 bg-brass/10" : "border-line hover:bg-plaster-deep/50"
                )}
              >
                <span className={cn("h-4 w-4 rounded-sm border flex items-center justify-center shrink-0", selected.has(r.businessId) ? "bg-brass border-brass text-panel" : "border-muted-ink/50")}>
                  {selected.has(r.businessId) && <CheckCircle2 className="h-3.5 w-3.5" />}
                </span>
                <Building2 className="h-4 w-4 text-pine shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-ink truncate">{r.businessName}{r.city ? ` · ${r.city}` : ""}</span>
                  <span className="block text-xs text-muted-ink truncate">
                    {r.phone ? `${r.phone}${r.fromAdminAccount ? " (owner account)" : " (property line)"}` : "No phone on file"}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Compose */}
        <div className="panel p-4 lg:col-span-2 space-y-3">
          <p className="text-sm font-medium text-ink flex items-center gap-2">
            <MessageCircle className="h-4 w-4 text-ok" /> Compose broadcast
          </p>
          <p className="text-xs text-muted-ink">
            Sent from the platform number {data?.displayPhone || "(not set)"} · {selected.size || 0} businesses selected
          </p>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={6}
            maxLength={4000}
            placeholder="Write the announcement, update or offer for your hotel owners…"
            className="w-full rounded-md border border-line bg-panel px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brass/40"
          />
          <div className="grid grid-cols-2 gap-2">
            <Input value={customPhone} onChange={(e) => setCustomPhone(e.target.value)} placeholder="+91 custom number" />
            <Input value={customName} onChange={(e) => setCustomName(e.target.value)} placeholder="Name (optional)" />
          </div>
          <Button onClick={send} disabled={sending || (!selected.size && !customPhone.trim())} className="w-full">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Send to {selected.size + (customPhone.trim() ? 1 : 0)} recipient{selected.size + (customPhone.trim() ? 1 : 0) === 1 ? "" : "s"}
          </Button>
        </div>
      </div>

      {/* History */}
      <div className="panel p-4">
        <p className="text-sm font-medium text-ink">Broadcast history</p>
        {!data?.history.length ? (
          <p className="text-xs text-muted-ink py-6 text-center">No platform messages sent yet.</p>
        ) : (
          <div className="mt-3 space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {data.history.map((h) => (
              <div key={h.id} className="rounded-md border border-line px-3 py-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm text-ink font-medium truncate">{h.toName || h.toPhone || "—"}</p>
                  <span className={cn(
                    "badge text-[10px]",
                    h.status === "sent" ? "border-ok/30 bg-ok/10 text-ok" :
                    h.status === "mock" ? "border-line-strong bg-panel text-muted-ink" :
                    "border-red-400/40 bg-red-500/10 text-red-600"
                  )}>
                    {h.status === "sent" ? <CheckCircle2 className="h-3 w-3" /> : h.status === "failed" ? <XCircle className="h-3 w-3" /> : <CircleDashed className="h-3 w-3" />}
                    {h.status}
                  </span>
                  <span className="text-[11px] text-muted-ink ml-auto">{fmtDateTime(h.createdAt)}</span>
                </div>
                <p className="text-xs text-muted-ink mt-1 break-words line-clamp-2">{h.body}</p>
                {h.error && <p className="text-[11px] text-red-600 mt-1 break-words">{h.error}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
