"use client";

import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Chip } from "@/components/ui/card";
import { changed, revokeCaptureToken, showError, useCaptureTokens } from "@/lib/data";
import { createCaptureToken } from "@/lib/integrations";
import { gmailScript } from "@/lib/gmail-script";
import type { CaptureToken } from "@/lib/types";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

function lastUsed(iso: string | null) {
  if (!iso) return "Never used";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "Used just now";
  if (mins < 60) return `Used ${mins} min ago`;
  if (mins < 60 * 24) return `Used ${Math.round(mins / 60)} h ago`;
  return `Used ${fmtDate(iso)}`;
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button size="sm" variant="secondary" aria-label={label}
      onClick={async () => {
        await navigator.clipboard.writeText(value).catch(() => undefined);
        setDone(true);
        setTimeout(() => setDone(false), 2000);
      }}>
      {done ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
      {done ? "Copied" : "Copy"}
    </Button>
  );
}

function CopyField({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="space-y-1">
      <span className="text-xs font-medium text-muted">{label}</span>
      <div className="flex items-center gap-2">
        <code data-testid={testId} className="min-w-0 flex-1 break-all rounded-[var(--radius-control)] border border-line bg-surface-muted px-3 py-2 font-mono text-[13px] leading-5 text-navy">
          {value}
        </code>
        <CopyButton value={value} label={`Copy ${label.toLowerCase()}`} />
      </div>
    </div>
  );
}

export function CaptureSettings() {
  const { tokens, loading } = useCaptureTokens();
  const [label, setLabel] = useState("Shortcut");
  const [making, setMaking] = useState(false);
  const [fresh, setFresh] = useState<{ label: string; token: string } | null>(null);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const endpoint = `${origin}/api/capture`;
  const live = tokens.filter((t) => !t.revoked_at);
  const revoked = tokens.filter((t) => t.revoked_at);

  async function make() {
    setMaking(true);
    try {
      const t = await createCaptureToken(label.trim() || "Shortcut");
      setFresh({ label: t.label, token: t.token });
      setLabel("Shortcut");
      changed();
    } catch (e) {
      showError(e instanceof Error ? e.message : "Helm couldn't make a capture token.");
    } finally {
      setMaking(false);
    }
  }

  return (
    <section aria-labelledby="capture" className="space-y-4">
      <div className="max-w-xl">
        <h2 id="capture" className="text-lg font-semibold text-navy">Capture from your watch and Mac</h2>
        <p className="text-[13px] leading-5 text-muted">
          An Apple Shortcut sends what you say to Helm as a task with no date, tidied up the same way as voice capture in Helm.
          It runs from the Action Button on your watch or iPhone, Siri, or a keyboard shortcut on your Mac.
        </p>
      </div>

      <Card className="space-y-3 p-4">
        <h3 className="text-[15px] font-semibold text-navy">1. Make a capture token</h3>
        <p className="text-[13px] leading-5 text-muted">
          The token lets the Shortcut add tasks and nothing else. One token is enough: Shortcuts syncs to your watch and Mac through iCloud.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs font-medium text-muted">
            Name
            <input aria-label="Token name" value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)}
              className="h-9 rounded-[var(--radius-control)] border border-line bg-white px-3 text-base text-navy md:text-[14px]" />
          </label>
          <Button size="sm" onClick={make} disabled={making}>
            <Plus className="size-4" aria-hidden="true" />{making ? "Making…" : "Make token"}
          </Button>
        </div>

        {fresh && (
          <div role="status" data-testid="fresh-token" className="space-y-3 rounded-[var(--radius-card)] border border-primary/40 bg-primary-soft/40 p-3">
            <p className="text-[13px] font-medium text-navy">
              Copy your “{fresh.label}” token now. Helm keeps only a fingerprint of it and can’t show it again.
            </p>
            <CopyField label="Token" value={fresh.token} testId="token-value" />
            <CopyField label="Authorization header value" value={`Bearer ${fresh.token}`} />
            <Button size="sm" variant="ghost" onClick={() => setFresh(null)}>I’ve copied it</Button>
          </div>
        )}

        {!loading && (
          <div className="space-y-2">
            {live.length === 0 && !fresh && <p className="text-[13px] text-muted">No tokens yet.</p>}
            {live.map((t) => <TokenRow key={t.id} token={t} />)}
            {revoked.length > 0 && (
              <details className="text-[13px] text-muted">
                <summary className="cursor-pointer">Revoked ({revoked.length})</summary>
                <ul className="mt-2 space-y-1">
                  {revoked.map((t) => (
                    <li key={t.id}>{t.label} · revoked {fmtDate(t.revoked_at!)} · {lastUsed(t.last_used_at).toLowerCase()}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </Card>

      <Card className="space-y-3 p-4">
        <h3 className="text-[15px] font-semibold text-navy">2. Build the Shortcut (once, on your iPhone)</h3>
        <CopyField label="Helm capture address" value={endpoint} testId="capture-endpoint" />
        <ol className="list-decimal space-y-2 pl-5 text-[14px] leading-6 text-navy">
          <li>Open <b>Shortcuts</b>, tap <b>+</b>, and name the shortcut <b>Helm Capture</b>.</li>
          <li>Add <b>Dictate Text</b>. Leave “Stop Listening” on <b>After Pause</b>.</li>
          <li>Add <b>Get Device Details</b> and set it to <b>Device Model</b>.</li>
          <li>
            Add <b>Get Contents of URL</b>. Paste the capture address above as the URL, then tap the arrow to expand it:
            <ul className="mt-1 list-disc space-y-1 pl-5">
              <li>Method: <b>POST</b></li>
              <li>Headers: add <b>Authorization</b> with the value <code className="font-mono text-[13px]">Bearer helm_cap_…</code> (copy “Authorization header value” above)</li>
              <li>Request Body: <b>JSON</b>. Add a Text field <b>text</b> set to the <b>Dictated Text</b> variable, and a Text field <b>source</b> set to <b>Device Model</b>.</li>
            </ul>
          </li>
          <li>Add <b>Get Dictionary Value</b>: Get <b>Value</b> for <b>message</b> in <b>Contents of URL</b>.</li>
          <li>Add <b>Show Result</b> with the <b>Dictionary Value</b>. This is the “Added to Helm” confirmation.</li>
          <li>Tap <b>ⓘ</b> at the bottom and turn on <b>Show on Apple Watch</b>.</li>
          <li>Run it once on the iPhone to test. Say “Buy milk and call the plumber” and check Helm under Not scheduled yet.</li>
        </ol>
        <p className="text-[13px] leading-5 text-muted">
          The token is saved inside the shortcut, so don’t share the shortcut with anyone. If it’s ever exposed, revoke the token here and paste in a new one.
        </p>
      </Card>

      <Card className="space-y-3 p-4">
        <h3 className="text-[15px] font-semibold text-navy">3. Put it where you’ll use it</h3>
        <div className="space-y-1">
          <h4 className="text-[14px] font-semibold text-navy">Apple Watch Ultra (Action Button)</h4>
          <ol className="list-decimal space-y-1 pl-5 text-[14px] leading-6 text-navy">
            <li>On the watch, open <b>Settings → Action Button</b>.</li>
            <li>Set Action to <b>Shortcut</b> and pick <b>Helm Capture</b>.</li>
            <li>Press the Action Button, speak, and pause. The watch shows “Added to Helm” and what was saved.</li>
          </ol>
          <p className="text-[13px] leading-5 text-muted">
            Helm Capture shows up on the watch a minute or two after step 7 above. The watch needs its iPhone nearby, Wi-Fi or cellular to reach Helm.
            You can also add the Shortcuts complication to a watch face.
          </p>
        </div>
        <div className="space-y-1">
          <h4 className="text-[14px] font-semibold text-navy">iPhone</h4>
          <ul className="list-disc space-y-1 pl-5 text-[14px] leading-6 text-navy">
            <li>Action Button: <b>Settings → Action Button</b>, swipe to <b>Shortcut</b>, pick <b>Helm Capture</b>.</li>
            <li>Back Tap: <b>Settings → Accessibility → Touch → Back Tap</b>, pick Double Tap, then <b>Helm Capture</b>.</li>
            <li>Siri: say “Helm Capture”.</li>
          </ul>
        </div>
        <div className="space-y-1">
          <h4 className="text-[14px] font-semibold text-navy">Mac (menu bar or keyboard shortcut)</h4>
          <ol className="list-decimal space-y-1 pl-5 text-[14px] leading-6 text-navy">
            <li>Open <b>Shortcuts</b> on the Mac. Helm Capture is already there through iCloud.</li>
            <li>Double-click it, then click <b>ⓘ</b> (Shortcut Details) in the top right.</li>
            <li>Turn on <b>Pin in Menu Bar</b>, and turn on <b>Use as Quick Action</b> and set a keyboard shortcut (for example ⌃⌥Space).</li>
          </ol>
          <p className="text-[13px] leading-5 text-muted">
            To type instead of talk on the Mac: duplicate the shortcut, call it Helm Capture (type), replace <b>Dictate Text</b> with <b>Ask for Input</b> (Text),
            and use the <b>Provided Input</b> variable as <b>text</b>. Give that copy the keyboard shortcut.
          </p>
        </div>
      </Card>

      <GmailCapture origin={origin} token={fresh?.token} />
    </section>
  );
}

/** Gmail: an Apps Script in each account sends emails labelled "Helm" to the Inbox. No Google access for Helm. */
function GmailCapture({ origin, token }: { origin: string; token?: string }) {
  const script = gmailScript(`${origin}/api/capture/email`, token);
  return (
    <Card className="space-y-3 p-4">
      <h3 id="gmail" className="text-[15px] font-semibold text-navy">4. Gmail: label an email “Helm”</h3>
      <p className="text-[13px] leading-5 text-muted">
        Give an email the <b>Helm</b> label (on your phone or Mac) and within 5 minutes it’s a task in Helm (Not scheduled yet), with a link back to the email.
        A small script in your Gmail account does the sending, so Helm gets no access to your mail. Do this once in each Gmail account.
      </p>
      <ol className="list-decimal space-y-2 pl-5 text-[14px] leading-6 text-navy">
        <li>Make a capture token above for this account (name it after the account, like “Gmail work”).</li>
        <li>Signed in to that Gmail account, open <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">script.google.com</a> to start a new project. Name it <b>Helm capture</b>.</li>
        <li>Replace the code with the script below, and paste your token where it says <code className="font-mono text-[13px]">PASTE_YOUR_HELM_CAPTURE_TOKEN</code>{token ? " (it’s already filled in with the token you just made)" : ""}. Save.</li>
        <li>Pick <b>setup</b> next to Run and click <b>Run</b>. Allow access when Google asks (it’s your own script reading your own mail).</li>
        <li>Label an email <b>Helm</b>. It shows up under Not scheduled yet and moves to the <b>Helm/Added</b> label.</li>
      </ol>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted">Script</span>
          <CopyButton value={script} label="Copy Gmail script" />
        </div>
        <pre data-testid="gmail-script" className="max-h-64 overflow-auto rounded-[var(--radius-control)] border border-line bg-surface-muted p-3 font-mono text-[12px] leading-5 text-navy">{script}</pre>
      </div>
      <p className="text-[13px] leading-5 text-muted">
        The same email is never added twice. To stop, delete the project at script.google.com or revoke its token here.
      </p>
    </Card>
  );
}

function TokenRow({ token }: { token: CaptureToken }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div data-testid="capture-token" className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-line px-3 py-2">
      <KeyRound className="size-4 shrink-0 text-muted" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-semibold text-navy">{token.label}</span>
        <span className="text-xs text-muted">Made {fmtDate(token.created_at)} · {lastUsed(token.last_used_at)}</span>
      </div>
      {confirming ? (
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted">The Shortcut stops working.</span>
          <Button size="sm" variant="secondary" onClick={() => setConfirming(false)}>Cancel</Button>
          <Button size="sm" variant="danger" onClick={() => revokeCaptureToken(token.id)}>Revoke</Button>
        </div>
      ) : (
        <>
          <Chip tone="success">Active</Chip>
          <Button size="sm" variant="ghost" onClick={() => setConfirming(true)} aria-label={`Revoke ${token.label}`}>Revoke</Button>
        </>
      )}
    </div>
  );
}
