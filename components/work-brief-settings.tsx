"use client";

import { useState } from "react";
import { RefreshCw, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { changed, disconnectTeamwork, setWorkBriefEnabled, showError, useWorkBriefSettings } from "@/lib/data";
import { connectTeamwork, makeWorkBrief } from "@/lib/integrations";

const input = "h-9 rounded-[var(--radius-control)] border border-line bg-white px-3 text-base text-navy md:text-[14px]";

/** Settings → Work brief: connect Teamwork (read-only), the weekday on/off switch, and Disconnect. */
export function WorkBriefSettings() {
  const { settings, loading } = useWorkBriefSettings();
  const [site, setSite] = useState("smamarketing.teamwork.com");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState(false);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await connectTeamwork(site, key);
      setKey("");
      changed();
    } catch (err) {
      showError(err instanceof Error ? err.message : "Helm couldn't connect Teamwork.");
    } finally {
      setBusy(false);
    }
  }

  async function makeNow() {
    setMaking(true);
    setMade(false);
    try {
      await makeWorkBrief();
      setMade(true);
      changed();
    } catch (err) {
      showError(err instanceof Error ? err.message : "Helm couldn't make the brief.");
    } finally {
      setMaking(false);
    }
  }

  return (
    <section aria-labelledby="work-brief" className="space-y-4">
      <div className="max-w-xl">
        <h2 id="work-brief" className="text-lg font-semibold text-navy">Work brief from Teamwork</h2>
        <p className="text-[13px] leading-5 text-muted">
          Monday to Friday at 6:30 AM, Helm reads your Teamwork tasks (overdue, due today, next 7 days) and any comments or
          messages that @mention you, and puts a short brief on Today. Helm only reads Teamwork. It never changes anything there.
        </p>
      </div>

      {loading ? null : settings ? (
        <Card className="space-y-4 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-navy">Connected to {settings.site}</p>
              <p className="text-[13px] text-muted">{settings.teamwork_name ? `As ${settings.teamwork_name}` : "Teamwork account connected"}</p>
            </div>
            <Button size="sm" variant="ghost" onClick={async () => { if (await disconnectTeamwork(settings.user_id)) changed(); }}>
              <Unplug className="size-4" aria-hidden="true" />Disconnect
            </Button>
          </div>

          <label className="flex cursor-pointer items-center gap-3 rounded-[var(--radius-card)] border border-line p-3">
            <input type="checkbox" role="switch" checked={settings.enabled} aria-label="Weekday morning brief"
              onChange={async (e) => { if (await setWorkBriefEnabled(settings.user_id, e.target.checked)) changed(); }}
              className="size-5 shrink-0 accent-[var(--primary)]" />
            <span className="min-w-0 flex-1 text-sm">
              <span className="block font-medium text-navy">Weekday morning brief</span>
              <span className="block text-xs text-muted">
                {settings.enabled ? "On: Monday to Friday at 6:30 AM ET." : "Off: no briefs until you switch it back on (handy for vacations)."}
              </span>
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={makeNow} disabled={making}>
              <RefreshCw className={`size-4 ${making ? "animate-spin" : ""}`} aria-hidden="true" />{making ? "Reading Teamwork…" : "Make today’s brief now"}
            </Button>
            {made && <span role="status" className="text-[13px] text-success">Done. It’s on Today.</span>}
          </div>
        </Card>
      ) : (
        <Card className="space-y-3 p-4">
          <h3 className="text-[15px] font-semibold text-navy">Connect Teamwork</h3>
          <p className="text-[13px] leading-5 text-muted">
            In Teamwork, open your profile picture, then Edit my details, then the API &amp; Mobile tab, and copy your API key.
            Helm keeps the key on the server and can’t show it again.
          </p>
          <form onSubmit={connect} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <label className="flex flex-col gap-1 text-xs font-medium text-muted">
              Teamwork address
              <input aria-label="Teamwork address" value={site} onChange={(e) => setSite(e.target.value)} className={input} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted">
              API key
              <input aria-label="Teamwork API key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} className={input} />
            </label>
            <Button size="sm" type="submit" disabled={busy || key.trim().length < 8 || !site.trim()}>
              {busy ? "Checking…" : "Connect"}
            </Button>
          </form>
        </Card>
      )}
    </section>
  );
}
