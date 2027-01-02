"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Users, Megaphone, Plus, Copy, Check, Loader2, TrendingUp, IndianRupee,
  AlertTriangle, Power,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useSession } from "@/lib/store";

interface Partner {
  id: string;
  name: string;
  code: string;
  type: string; // referral | agent
  phone: string;
  active: boolean;
  createdAt: string;
  stats: { bookings: number; revenue: number; settled: number };
}

interface ReferralsData {
  partners: Partner[];
  summary: { partners: number; bookings: number; revenue: number };
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export default function ReferralsView() {
  const user = useSession((s) => s.user);
  const { toast } = useToast();
  const isAdmin = user?.role === "hotel_admin";

  const [data, setData] = useState<ReferralsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState<"referral" | "agent">("referral");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const d = await api<ReferralsData>("/api/referrals");
      setData(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load referrals");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const addPartner = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await api("/api/referrals", { method: "POST", body: JSON.stringify({ name: name.trim(), type, phone: phone.trim() }) });
      toast({ title: "Partner added", description: `${name.trim()} — code generated. Share it to track bookings.` });
      setName(""); setPhone(""); setType("referral");
      setAddOpen(false);
      await load();
    } catch (e) {
      toast({ title: "Could not add the partner", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (p: Partner) => {
    setBusyId(p.id);
    try {
      await api(`/api/referrals/${p.id}`, { method: "PATCH", body: JSON.stringify({ active: !p.active }) });
      await load();
    } catch (e) {
      toast({ title: "Update failed", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  const copyCode = (code: string) => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(code);
      window.setTimeout(() => setCopied(null), 2000);
    });
  };

  const typeLabel = (t: string) => (t === "agent" ? "Travel Agent" : "Referral");

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-md border border-line bg-plaster/40 px-3 py-2">
          <p className="text-[11px] uppercase tracking-wider text-muted-ink">Active partners</p>
          <p className="font-display font-semibold text-lg text-pine">{data ? data.summary.partners : "—"}</p>
        </div>
        <div className="rounded-md border border-line bg-plaster/40 px-3 py-2">
          <p className="text-[11px] uppercase tracking-wider text-muted-ink">Bookings via codes</p>
          <p className="font-display font-semibold text-lg text-pine">{data ? data.summary.bookings : "—"}</p>
        </div>
        <div className="rounded-md border border-line bg-plaster/40 px-3 py-2">
          <p className="text-[11px] uppercase tracking-wider text-muted-ink">Revenue via codes</p>
          <p className="font-display font-semibold text-lg text-pine">{data ? inr(data.summary.revenue) : "—"}</p>
        </div>
      </div>

      {/* Partners */}
      <div className="panel">
        <div className="panel-header">
          <p className="panel-title flex items-center gap-2"><Megaphone className="h-4 w-4 text-brass" /> Referral &amp; agent partners</p>
          {isAdmin && (
            <button type="button" className="btn-pine h-8" onClick={() => setAddOpen((o) => !o)} aria-expanded={addOpen}>
              <Plus className="h-4 w-4" /> Add partner
            </button>
          )}
        </div>

        {addOpen && isAdmin && (
          <div className="px-4 pb-3 space-y-2.5 border-b border-line">
            <div className="grid sm:grid-cols-2 gap-2.5">
              <div>
                <label className="field-label">Partner name *</label>
                <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ramesh Travels / Balkishan" />
              </div>
              <div>
                <label className="field-label">Type</label>
                <select className="field" value={type} onChange={(e) => setType(e.target.value as "referral" | "agent")}>
                  <option value="referral">Referral (guest / contact)</option>
                  <option value="agent">Travel Agent</option>
                </select>
              </div>
              <div>
                <label className="field-label">Phone (optional)</label>
                <input className="field font-mono text-[13px]" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 …" />
              </div>
            </div>
            <button type="button" className="btn-pine h-9" disabled={!name.trim() || saving} onClick={() => void addPartner()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create &amp; generate code
            </button>
          </div>
        )}

        <div className="px-4 py-3">
          {loading ? (
            <div className="space-y-3">
              <div className="skeleton h-10 rounded" />
              <div className="skeleton h-10 rounded w-2/3" />
            </div>
          ) : error ? (
            <p className="text-sm text-danger">{error}</p>
          ) : !data || data.partners.length === 0 ? (
            <div className="text-center py-8 space-y-1.5">
              <Users className="h-8 w-8 text-muted-ink mx-auto" />
              <p className="text-sm text-muted-ink">
                Koi partner nahi — Add partner se naam daalein, code auto-generate hoga.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.partners.map((p) => (
                <div key={p.id} className={cn("rounded-md border px-3 py-2.5", p.active ? "border-line bg-panel" : "border-line bg-plaster/60 opacity-75")}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-pine flex items-center gap-2">
                        {p.name}
                        <span className={cn("badge", p.type === "agent" ? "border-violet-500/40 bg-violet-500/10 text-violet-600" : "border-orange-500/40 bg-orange-500/10 text-orange-600")}>
                          {p.type === "agent" ? "Travel Agent" : "Referral"}
                        </span>
                        {!p.active && <span className="badge border-line-strong bg-plaster text-muted-ink">inactive</span>}
                      </p>
                      <p className="text-[11.5px] text-muted-ink mt-0.5">
                        {p.phone || "no phone"} · bookings {p.stats.bookings} · revenue {inr(p.stats.revenue)}
                        {p.stats.settled > 0 ? ` · ${p.stats.settled} checked out` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <code className="rounded border border-line bg-plaster px-2 py-1 font-mono text-[12px] font-semibold tracking-wider text-ink">{p.code}</code>
                      <button
                        type="button"
                        className="btn-ghost h-7 w-7 p-0"
                        aria-label={`Copy code ${p.code}`}
                        onClick={() => copyCode(p.code)}
                      >
                        {copied === p.code ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          className="btn-ghost h-7 px-2 text-[11.5px]"
                          disabled={busyId === p.id}
                          onClick={() => void toggleActive(p)}
                          title={p.active ? "Deactivate — code naye bookings me nahi dikhega" : "Reactivate"}
                        >
                          {busyId === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Power className="h-3.5 w-3.5" />}
                          {p.active ? "Deactivate" : "Activate"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* How it works */}
      <div className="panel px-4 py-3 text-[12.5px] text-muted-ink space-y-1">
        <p className="font-medium text-ink">Kaise kaam karta hai</p>
        <p>1. Partner add karein — code auto-generate hota hai (copy karke share karein).</p>
        <p>2. Nayi booking me Source me <b className="text-ink">Referral</b> ya <b className="text-ink">Travel Agent</b> chunein aur partner ka code lagayein.</p>
        <p>3. Yahan har partner ke bookings aur revenue live dikhte hain.</p>
      </div>
    </div>
  );
}
