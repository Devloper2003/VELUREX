"use client";

import { useEffect } from "react";
import { useSession } from "@/lib/store";
import { useImpersonation } from "@/lib/owner-store";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { AppShell } from "@/components/shell/AppShell";
import { OwnerShell } from "@/components/owner/OwnerShell";
import { ImpersonationBanner } from "@/components/owner/ImpersonationBanner";
import { isPlatformRole } from "@/lib/owner-roles";
import { Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

/**
 * Google Business Profile connects via a round-trip to Google's consent screen
 * (/api/settings/google/callback) which returns to "/" with ?gbp=… — surface
 * the outcome as a toast and clean the URL.
 */
function useGoogleReturnToast() {
  const { toast } = useToast();
  useEffect(() => {
    const url = new URL(window.location.href);
    const outcome = url.searchParams.get("gbp");
    if (!outcome) return;
    const reason = url.searchParams.get("reason");
    const name = url.searchParams.get("name");
    url.searchParams.delete("gbp");
    url.searchParams.delete("reason");
    url.searchParams.delete("name");
    window.history.replaceState({}, "", url.toString());
    if (outcome === "connected") {
      toast({ title: "Google Business Profile connected", description: name ? `Listing: ${name} — open Settings to see live reviews` : "Open Settings to see live reviews" });
    } else {
      toast({ title: "Google Business Profile not connected", description: reason ?? "Google sign-in did not complete", variant: "destructive" });
    }
  }, [toast]);
}

export default function Home() {
  useGoogleReturnToast();
  const { user, hydrated, token } = useSession();
  const impersonation = useImpersonation();

  // Guard: an impersonation session whose owner token is gone → drop the flag.
  useEffect(() => {
    if (impersonation.active && !token) {
      impersonation.end();
    }
  }, [token]);

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-plaster flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-brass" />
          <p className="text-sm text-muted-ink tracking-wide">Velurex HMS</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  // Platform console — the software owner AND invited team members
  // (platform_admin / platform_support / platform_finance) all land here.
  if (isPlatformRole(user.role)) {
    return <OwnerShell />;
  }

  return (
    <div className="min-h-screen flex flex-col">
      {impersonation.active && <ImpersonationBanner />}
      <div className="flex-1 flex flex-col">
        <AppShell />
      </div>
    </div>
  );
}
