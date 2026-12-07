import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Google sends the user back here; exchange the code for a session and save Google Calendar tokens.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const providerToken = data.session?.provider_token;
      const refreshToken = data.session?.provider_refresh_token;
      if (providerToken) {
        // Saved through a database function: the browser may write these tokens but never read them back.
        await supabase.rpc("save_google_tokens", {
          p_access_token: providerToken,
          p_refresh_token: refreshToken ?? null,
          p_expires_in: 3600,
        });
      }
      // Back to the page that asked for Google access (a same-site path only).
      const next = searchParams.get("next") ?? "";
      // Claude's sign-in comes back to its consent page with the request id.
      const safe = (/^\/[A-Za-z0-9/_-]*$/.test(next) || /^\/oauth\/consent\?authorization_id=[A-Za-z0-9_-]{8,128}$/.test(next))
        && !next.startsWith("//") ? next : "/actions";
      return NextResponse.redirect(`${origin}${safe}`);
    }
  }
  return NextResponse.redirect(`${origin}/login?error=auth`);
}
