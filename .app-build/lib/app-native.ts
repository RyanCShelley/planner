import { callbackCode, APP_CALLBACK, api } from "./app-shell";
import { createClient } from "./supabase/client";

/** What only the iPhone app does. Loaded with import() from code behind IN_APP, so the website never downloads it. */

/**
 * Google sign-in in Safari's sheet: Google refuses to sign people in inside an app's own web view.
 * The code that comes back is useless without the secret this app kept (PKCE).
 */
export async function signInFromApp(scopes: string): Promise<string | null> {
  const [{ App }, { Browser }] = await Promise.all([import("@capacitor/app"), import("@capacitor/browser")]);
  const supabase = createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: APP_CALLBACK, skipBrowserRedirect: true, scopes, queryParams: { access_type: "offline", prompt: "consent" } },
  });
  if (error || !data.url) return error?.message ?? "Couldn't start Google sign-in.";

  let finish: (returned: string | null) => void = () => {};
  const returned = new Promise<string | null>((resolve) => { finish = resolve; });
  const listeners = [
    await App.addListener("appUrlOpen", ({ url }) => { if (url.startsWith(APP_CALLBACK)) finish(url); }),
    // The sheet was closed by hand. When sign-in worked, the address above arrives first.
    await Browser.addListener("browserFinished", () => finish(null)),
  ];
  try {
    await Browser.open({ url: data.url });
    const back = await returned;
    if (!back) return "Sign-in was cancelled.";
    await Browser.close().catch(() => {});
    const code = callbackCode(back);
    if (!code) return "Google sign-in didn't finish. Try again.";
    const { data: signedIn, error: failed } = await supabase.auth.exchangeCodeForSession(code);
    if (failed) return failed.message;
    // Same as app/auth/callback on the website: the database keeps the calendar tokens, and nobody can read them back.
    const token = signedIn.session?.provider_token;
    if (token)
      await supabase.rpc("save_google_tokens", { p_access_token: token, p_refresh_token: signedIn.session?.provider_refresh_token ?? null, p_expires_in: 3600 });
    return null;
  } finally {
    await Promise.all(listeners.map((l) => l.remove()));
  }
}

const DEVICE_TOKEN = "helm-apple-push-token";

/** Ask to send notifications and remember the address Apple gives this iPhone. Returns a problem, or null. */
export async function enableApplePush(): Promise<string | null> {
  const [{ PushNotifications }, { Preferences }] = await Promise.all([import("@capacitor/push-notifications"), import("@capacitor/preferences")]);
  if ((await PushNotifications.requestPermissions()).receive !== "granted")
    return "Notifications are off for Helm. Turn them on in the iPhone's Settings app.";
  let finish: (r: { token?: string; problem?: string }) => void = () => {};
  const answer = new Promise<{ token?: string; problem?: string }>((resolve) => { finish = resolve; });
  const listeners = [
    await PushNotifications.addListener("registration", ({ value }) => finish({ token: value })),
    await PushNotifications.addListener("registrationError", ({ error }) => finish({ problem: `Apple refused: ${error}` })),
  ];
  const timer = setTimeout(() => finish({ problem: "Apple didn't answer. Check the connection and try again." }), 15_000);
  try {
    await PushNotifications.register();
    const { token, problem } = await answer;
    if (!token) return problem ?? "Apple didn't answer.";
    await Preferences.set({ key: DEVICE_TOKEN, value: token });
    return null;
  } finally {
    clearTimeout(timer);
    await Promise.all(listeners.map((l) => l.remove()));
  }
}

/** One notification to this iPhone, by way of Helm's server and Apple. */
export async function sendAppleTest(headers: HeadersInit): Promise<{ sent: number; devices: number }> {
  const { Preferences } = await import("@capacitor/preferences");
  const { value } = await Preferences.get({ key: DEVICE_TOKEN });
  if (!value) return { sent: 0, devices: 0 };
  const res = await fetch(api("/api/push/apple/test"), {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ device_token: value }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.detail ?? `Helm answered ${res.status}`);
  return { sent: 1, devices: 1 };
}
