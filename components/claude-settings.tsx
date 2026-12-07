"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import { showError } from "@/lib/data";

type Grant = { client: { id: string; name: string }; scopes: string[]; granted_at: string };

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** Settings → Claude: the address to give Claude, and the apps that are connected (with Disconnect). */
export function ClaudeSettings() {
  const [origin, setOrigin] = useState("");
  const [grants, setGrants] = useState<Grant[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => setOrigin(window.location.origin), []);
  const url = `${origin}/api/mcp`;

  async function load() {
    const { data, error } = await createClient().auth.oauth.listGrants();
    if (error) return setUnavailable(true);
    setGrants(data ?? []);
  }
  useEffect(() => void load(), []);

  async function disconnect(g: Grant) {
    const { error } = await createClient().auth.oauth.revokeGrant({ clientId: g.client.id });
    if (error) return showError(error.message);
    void load();
  }

  return (
    <section aria-labelledby="claude" className="space-y-4">
      <div className="max-w-xl">
        <h2 id="claude" className="text-lg font-semibold text-navy">Use Helm from Claude</h2>
        <p className="text-[13px] leading-5 text-muted">
          Ask Claude about anything in Helm and have it add, change, complete or delete tasks, projects and notes.
          Claude asks you before each change. It works in Claude on the web, the Mac and iPhone apps, and Claude Code.
        </p>
      </div>

      <Card className="space-y-3 p-4">
        <h3 className="text-[15px] font-semibold text-navy">Connect Claude (once)</h3>
        <div className="space-y-1">
          <span className="text-xs font-medium text-muted">Helm connector address</span>
          <div className="flex items-center gap-2">
            <code data-testid="mcp-url" className="min-w-0 flex-1 break-all rounded-[var(--radius-control)] border border-line bg-surface-muted px-3 py-2 font-mono text-[13px] leading-5 text-navy">{url}</code>
            <Button size="sm" variant="secondary" aria-label="Copy connector address"
              onClick={async () => {
                await navigator.clipboard.writeText(url).catch(() => undefined);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}>
              {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
        <ol className="list-decimal space-y-2 pl-5 text-[14px] leading-6 text-navy">
          <li>In Claude on the web or the Mac app, open <b>Settings → Connectors</b> and click <b>Add custom connector</b>.</li>
          <li>Name it <b>Helm</b>, paste the address above, and click <b>Add</b>.</li>
          <li>Click <b>Connect</b>. Helm opens, you sign in if needed, and you click <b>Allow</b>.</li>
          <li>It now works in every Claude app, including iPhone. Try “What’s on my plate today in Helm?”</li>
        </ol>
      </Card>

      <Card className="space-y-3 p-4">
        <h3 className="text-[15px] font-semibold text-navy">Connected apps</h3>
        {unavailable && <p className="text-[13px] text-muted">Connected apps can’t be listed right now.</p>}
        {grants?.length === 0 && <p className="text-[13px] text-muted">Nothing is connected yet.</p>}
        {grants?.map((g) => (
          <div key={g.client.id} data-testid="oauth-grant" className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-line px-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-medium text-navy">{g.client.name || "Unnamed app"}</div>
              <div className="text-[12px] text-muted">Connected {fmtDate(g.granted_at)}</div>
            </div>
            <Button size="sm" variant="secondary" onClick={() => void disconnect(g)}>
              <Unplug className="size-4" aria-hidden="true" />Disconnect
            </Button>
          </div>
        ))}
      </Card>
    </section>
  );
}
