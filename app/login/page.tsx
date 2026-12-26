"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IN_APP } from "@/lib/app-shell";
import { createClient } from "@/lib/supabase/client";
import { GOOGLE_SCOPES } from "@/lib/integrations";
import { HelmCompass } from "@/components/brand/helm-compass";

export default function LoginPage() {
  const router = useRouter();
  const [authError, setAuthError] = useState<string | null>(null);

  async function signInWithGoogle() {
    setAuthError(null);
    if (IN_APP) {
      const { signInFromApp } = await import("@/lib/app-native");
      const problem = await signInFromApp(GOOGLE_SCOPES);
      if (problem) setAuthError(problem);
      else router.replace("/helm");
      return;
    }
    const supabase = createClient();
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        scopes: GOOGLE_SCOPES,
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
    if (!error) window.location.href = "/helm";
  }

  return (
    <main className="relative flex min-h-dvh flex-col overflow-hidden bg-[#0A1B2B] text-white">
      {/* Full-bleed ocean captain artwork with Figma's deep navy-blue atmospheric overlay */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <img
          src="/brand/login-captain.jpg"
          alt=""
          className="h-[74%] w-full object-cover object-[center_22%] md:h-full md:object-[68%_24%]"
        />
        <div
          className="absolute inset-0 md:hidden"
          style={{
            background:
              "linear-gradient(180deg, rgba(16,35,55,0.45) 0%, rgba(16,35,55,0.12) 26%, rgba(10,27,43,0.72) 58%, #0A1B2B 74%)",
          }}
        />
        <div
          className="absolute inset-0 hidden md:block"
          style={{
            background:
              "linear-gradient(90deg, #0A1B2B 0%, rgba(10,27,43,0.92) 38%, rgba(16,35,55,0.38) 68%, rgba(16,35,55,0.18) 100%)",
          }}
        />
      </div>

      {/* Content stage */}
      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-6xl flex-col justify-between px-6 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(1.75rem+env(safe-area-inset-top))] md:px-12 md:py-12">
        <header className="flex items-center gap-2.5">
          <HelmCompass className="size-8 text-white" />
          <span className="text-[25px] font-bold tracking-[-0.03em] text-white">helm.</span>
        </header>

        <section className="mt-auto w-full max-w-[390px] pt-12 md:my-auto md:pt-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#9CCFFF]">
            Your planner, in conversation
          </p>
          <h1 className="mt-3 text-[40px] font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-[46px]">
            Make time for
            <br />
            what matters.
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-white/80">
            Plan your day, stay focused, and reflect with Helm.
          </p>

          <button
            type="button"
            onClick={signInWithGoogle}
            className="mt-7 flex h-[54px] w-full items-center justify-center gap-3 rounded-full bg-white px-5 text-[15px] font-semibold text-navy shadow-[0_10px_28px_rgba(0,0,0,0.28)] transition-transform hover:bg-[#F4F7FB] active:scale-[0.99]"
          >
            <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden="true">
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

          {authError && (
            <p role="alert" className="mt-3 text-center text-sm text-[#F2C744]">
              {authError}
            </p>
          )}

          {process.env.NEXT_PUBLIC_E2E === "1" && (
            <form onSubmit={testSignIn} className="mt-7 space-y-2 border-t border-white/15 pt-5">
              <input
                name="email"
                aria-label="Email"
                placeholder="Email"
                className="h-11 w-full rounded-xl border border-white/20 bg-white px-3 text-base text-navy placeholder:text-muted md:text-sm"
              />
              <input
                name="password"
                type="password"
                aria-label="Password"
                placeholder="Password"
                className="h-11 w-full rounded-xl border border-white/20 bg-white px-3 text-base text-navy placeholder:text-muted md:text-sm"
              />
              <button className="h-11 w-full rounded-xl border border-white/25 bg-white/10 px-4 text-sm font-semibold text-white hover:bg-white/20">
                Test sign-in
              </button>
            </form>
          )}
        </section>

        <div className="hidden md:block" aria-hidden="true" />
      </div>
    </main>
  );
}
