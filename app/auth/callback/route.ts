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
        const expiresAt = new Date(Date.now() + 3600 * 1000).toISOString();
        await supabase.from("user_integrations").upsert(
          {
            provider: "google_calendar",
            access_token: providerToken,
            ...(refreshToken ? { refresh_token: refreshToken } : {}),
            expires_at: expiresAt,
          },
          { onConflict: "user_id,provider" },
        );
      }
      return NextResponse.redirect(`${origin}/actions`);
    }
  }
  return NextResponse.redirect(`${origin}/login?error=auth`);
}
