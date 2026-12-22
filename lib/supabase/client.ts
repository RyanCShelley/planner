import { createBrowserClient } from "@supabase/ssr";
import { createClient as createPlainClient, type SupabaseClient } from "@supabase/supabase-js";
import { IN_APP } from "../app-shell";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

let appClient: SupabaseClient | undefined;

/** The iPhone app has no cookies to share with a server: its session is kept in the app's own storage. */
function createAppClient() {
  // Await the module, never the plugin itself: a plugin answers any name, so await would take it for a promise.
  const store = () => import("@capacitor/preferences");
  return createPlainClient(url, key, {
    auth: {
      flowType: "pkce",
      detectSessionInUrl: false,
      storage: {
        getItem: async (k) => (await (await store()).Preferences.get({ key: k })).value,
        setItem: async (k, value) => (await store()).Preferences.set({ key: k, value }),
        removeItem: async (k) => (await store()).Preferences.remove({ key: k }),
      },
    },
  });
}

export function createClient(): SupabaseClient {
  if (IN_APP) return (appClient ??= createAppClient());
  return createBrowserClient(url, key);
}
