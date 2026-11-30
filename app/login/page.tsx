"use client";

import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  async function signInWithGoogle() {
    const supabase = createClient();
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        scopes: "https://www.googleapis.com/auth/calendar.readonly",
        queryParams: { access_type: "offline", prompt: "consent" },
      },
    });
  }

  // Password sign-in exists only for automated E2E tests (NEXT_PUBLIC_E2E=1); real sign-in is Google only.
  async function testSignIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const { error } = await createClient().auth.signInWithPassword({
      email: String(f.get("email")),
      password: String(f.get("password")),
    });
    if (!error) window.location.href = "/inbox";
  }

  return (
    <main
      className="relative grid min-h-dvh place-items-center bg-[var(--navy)] bg-cover bg-center p-5"
      style={{ backgroundImage: "url('/brand/login-ocean.jpg')" }}
    >
      <div className="pointer-events-none absolute inset-0 bg-[var(--navy)]/25" />

      <div className="relative z-10 w-full max-w-[400px] rounded-[24px] border border-[var(--sun-strong)]/35 bg-[var(--navy)]/88 px-8 py-10 text-center shadow-[0_24px_70px_rgba(4,14,24,0.65)] backdrop-blur-md sm:px-10 sm:py-12">
        <div className="flex flex-col items-center">
          <img
            src="/brand/helm-logo.png"
            alt="Helm"
            className="h-36 w-auto object-contain"
          />

          <p className="mt-4 text-[12px] font-semibold uppercase tracking-[0.16em] leading-[1.65] text-[var(--text)]">
            SMALL COURSE CORRECTIONS,
            <br />
            LIFE ON PURPOSE.
          </p>

          <svg viewBox="0 0 180 14" className="mt-4 h-3.5 w-36" aria-hidden>
            <path d="M6 9 Q46 1 90 7 T174 4 Q134 11 90 9 T6 9 Z" fill="var(--sun-strong)" />
          </svg>
        </div>

        <div className="mt-8">
          <button
            type="button"
            onClick={signInWithGoogle}
            className="flex w-full items-center justify-center gap-3 rounded-xl bg-[var(--primary-soft)] px-4 py-3.5 text-sm font-semibold text-[var(--navy)] shadow-sm transition hover:bg-white"
          >
            <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3a7.17 7.17 0 0 1-10.68-3.77H1.39v3.1A12 12 0 0 0 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.38 14.33a7.2 7.2 0 0 1 0-4.66v-3.1H1.39a12 12 0 0 0 0 10.86l3.99-3.1Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.39 6.57l3.99 3.1A7.16 7.16 0 0 1 12 4.75Z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>
        </div>

        {process.env.NEXT_PUBLIC_E2E === "1" && (
          <form onSubmit={testSignIn} className="mt-6 space-y-2 border-t border-white/15 pt-5">
            <input
              name="email"
              aria-label="Email"
              placeholder="Email"
              className="w-full rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-sm text-white placeholder:text-white/50"
            />
            <input
              name="password"
              type="password"
              aria-label="Password"
              placeholder="Password"
              className="w-full rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-sm text-white placeholder:text-white/50"
            />
            <button className="w-full rounded-lg border border-white/25 px-4 py-2 text-sm text-white">
              Test sign-in
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
