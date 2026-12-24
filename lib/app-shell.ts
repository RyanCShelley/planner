/**
 * Helm inside the Capacitor iPhone app. The bundled pages run at capacitor://localhost with no local
 * web server, so API calls target NEXT_PUBLIC_HELM_API_ORIGIN and the app handles custom URL deep links
 * from Google Sign-In and iOS Home Screen / Lock Screen Quick Access Widgets.
 * On the website IN_APP is false and everything stays same-origin.
 */
export const IN_APP = process.env.NEXT_PUBLIC_HELM_APP === "1";

const API_ORIGIN = IN_APP ? (process.env.NEXT_PUBLIC_HELM_API_ORIGIN ?? "").replace(/\/$/, "") : "";

/** Where an API path lives: same origin on the web, live Helm origin from the iPhone app. */
export const api = (path: string) => `${API_ORIGIN}${path}`;

export const APP_SCHEME = "app.holdthehelm.ios";

/** Google sends sign-in back to this address, which iOS opens in Helm. Listed in Supabase redirect URLs. */
export const APP_CALLBACK = `${APP_SCHEME}://auth/callback`;

/** The one-time code in a sign-in callback URL, or null when the URL isn't ours or sign-in was refused. */
export function callbackCode(url: string): string | null {
  if (!url.startsWith(`${APP_CALLBACK}?`)) return null;
  return new URLSearchParams(url.slice(APP_CALLBACK.length + 1).split("#")[0]).get("code");
}

export type DeepLinkTarget = {
  route: string;
  action?: "voice" | "capture";
};

/**
 * Parse an iOS deep link (from Home Screen / Lock Screen Quick Access Widgets or Shortcuts).
 * Returns null for non-Helm URLs or OAuth callbacks (handled separately by signInFromApp).
 */
export function parseDeepLink(url: string): DeepLinkTarget | null {
  const prefix = `${APP_SCHEME}://`;
  if (!url.startsWith(prefix)) return null;
  const rest = url.slice(prefix.length).split("#")[0];
  const [rawHost] = rest.split("?");
  const host = rawHost.replace(/^\/+|\/+$/g, "").toLowerCase();
  if (!host || host === "auth/callback" || host.startsWith("auth/")) return null;

  switch (host) {
    case "voice":
    case "speak":
      return { route: "/helm", action: "voice" };
    case "capture":
    case "add":
      return { route: "/helm", action: "capture" };
    case "devotional":
      return { route: "/notebooks?write=devotional" };
    case "today":
    case "helm":
      return { route: "/helm" };
    case "tasks":
    case "actions":
      return { route: "/actions" };
    case "companion":
    case "pilot":
    case "navigator":
    case "channels":
      return { route: "/companion" };
    case "notes":
    case "notebooks":
      return { route: "/notebooks" };
    default:
      return { route: "/helm" };
  }
}
