"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { GOOGLE_SCOPES } from "@/lib/integrations";
import { HelmLockup } from "@/components/brand/helm-logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

// Supabase Auth's OAuth server sends Claude's sign-in here (Authentication > OAuth Server >
// Authorization path). Ryan signs in with Google if needed, sees which app is asking, and allows or denies.
type Details = { authorization_id: string; client: { id: string; name: string }; user: { email: string } };
type State =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "ask"; details: Details }
  | { kind: "redirecting" }
  | { kind: "error"; message: string };

function Consent() {
  const id = useSearchParams().get("authorization_id") ?? "";
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(id)) {
      setState({ kind: "error", message: "This sign-in link is missing its request. Start again from Claude." });
      return;
    }
    const supabase = createClient();
    void (async () => {
      const { data: user } = await supabase.auth.getUser();
      if (!user.user) return setState({ kind: "signed-out" });
      const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
      if (error || !data) return setState({ kind: "error", message: error?.message ?? "Helm couldn't read this request. Start again from Claude." });
      if ("authorization_id" in data) return setState({ kind: "ask", details: data as unknown as Details });
      setState({ kind: "redirecting" }); // already allowed before: straight back to the app
      window.location.assign(data.redirect_url);
    })();
  }, [id]);

  async function signIn() {
    const next = `/oauth/consent?authorization_id=${id}`;
    await createClient().auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        scopes: GOOGLE_SCOPES,
        queryParams: { access_type: "offline", prompt: "consent" },
      },
    });
  }

  async function decide(allow: boolean) {
    setBusy(true);
    const oauth = createClient().auth.oauth;
    const { data, error } = allow
      ? await oauth.approveAuthorization(id, { skipBrowserRedirect: true })
      : await oauth.denyAuthorization(id, { skipBrowserRedirect: true });
    if (error || !data) {
      setBusy(false);
      return setState({ kind: "error", message: error?.message ?? "That didn't go through. Start again from Claude." });
    }
    setState({ kind: "redirecting" });
    window.location.assign(data.redirect_url);
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-bg px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <HelmLockup className="h-9 text-[19px]" />
        <Card className="space-y-4 p-6">
          {state.kind === "loading" && <p className="text-[14px] text-muted">Checking the request…</p>}
          {state.kind === "redirecting" && <p className="text-[14px] text-muted">Taking you back…</p>}
          {state.kind === "error" && (
            <>
              <h1 className="text-xl font-semibold text-navy">That didn’t work</h1>
              <p role="alert" className="text-[14px] leading-6 text-muted">{state.message}</p>
            </>
          )}
          {state.kind === "signed-out" && (
            <>
              <h1 className="text-xl font-semibold text-navy">Sign in to connect</h1>
              <p className="text-[14px] leading-6 text-muted">An app wants to connect to your Helm. Sign in first, then you’ll choose whether to allow it.</p>
              <Button className="w-full" onClick={signIn}>Sign in with Google</Button>
            </>
          )}
          {state.kind === "ask" && (
            <>
              <h1 className="text-xl font-semibold text-navy">Allow {state.details.client.name || "this app"} to use your Helm?</h1>
              <p className="text-[14px] leading-6 text-navy">
                It will be able to <b>read</b> your areas, projects, goals, tasks and notes, and to <b>add, change, complete and delete</b> them.
              </p>
              <p className="text-[13px] leading-5 text-muted">
                Signed in as {state.details.user.email}. Only allow apps you trust, such as Claude. You can disconnect it any time in Settings → Claude.
              </p>
              <div className="flex gap-2">
                <Button className="flex-1" onClick={() => decide(true)} disabled={busy}>Allow</Button>
                <Button className="flex-1" variant="secondary" onClick={() => decide(false)} disabled={busy}>Deny</Button>
              </div>
            </>
          )}
        </Card>
      </div>
    </main>
  );
}

export default function OAuthConsentPage() {
  return (
    <Suspense>
      <Consent />
    </Suspense>
  );
}
