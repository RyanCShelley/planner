/**
 * Helm inside the iPhone app (Capacitor). The pages ship inside the app and run at capacitor://localhost, so
 * there is no web server beside them: API calls name the live site, and the app keeps its own session.
 * Built by scripts/build-app.mjs; on the website IN_APP is false and nothing here changes anything.
 */
export const IN_APP = process.env.NEXT_PUBLIC_HELM_APP === "1";

const API_ORIGIN = IN_APP ? (process.env.NEXT_PUBLIC_HELM_API_ORIGIN ?? "") : "";

/** Where an API path lives: the same site on the web, the live site from the app. */
export const api = (path: string) => `${API_ORIGIN}${path}`;

/** Google sends sign-in back to this address, which iOS opens in Helm. Listed in Supabase's redirect URLs. */
export const APP_CALLBACK = "app.holdthehelm.ios://auth/callback";

/** The one-time code in a sign-in address, or null when the address isn't ours or sign-in was refused. */
export function callbackCode(url: string): string | null {
  if (!url.startsWith(`${APP_CALLBACK}?`)) return null;
  return new URLSearchParams(url.slice(APP_CALLBACK.length + 1).split("#")[0]).get("code");
}
