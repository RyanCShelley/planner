"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IN_APP } from "@/lib/app-shell";
import { createClient } from "@/lib/supabase/client";
import { GOOGLE_SCOPES } from "@/lib/integrations";
import { HelmLockup } from "@/components/brand/helm-logo";
import { Lighthouse } from "@/components/brand/lighthouse";

export default function LoginPage() {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);

  async function signInWithGoogle() {
    if (IN_APP) {
      setProblem(null);
      const failed = await (await import("@/lib/app-native")).signInFromApp(GOOGLE_SCOPES);
      if (failed) setProblem(failed);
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
    if (!error) { if (IN_APP) router.replace("/helm"); else window.location.href = "/helm"; }
  }

  return (
    <main className="grid min-h-dvh bg-bg lg:grid-cols-[minmax(440px,1fr)_1.15fr]">
      <section className="flex flex-col px-6 py-8 sm:px-12 lg:py-12">
        <HelmLockup className="h-9 text-[19px]" />

        <div className="mx-auto flex w-full max-w-[380px] flex-1 flex-col justify-center py-10">
          <Lighthouse className="mb-8 aspect-[4/3] w-full overflow-hidden rounded-[var(--radius-panel)] border border-line lg:hidden" />
          <h1 className="text-[32px] font-bold leading-10 tracking-[-0.02em] text-navy">Set your course.</h1>
          <p className="mt-3 text-[15px] leading-6 text-muted">
            Capture what&rsquo;s on your mind, choose what matters, and make steady course corrections.
          </p>

          <button
            type="button"
            onClick={signInWithGoogle}
            className="mt-8 flex h-12 w-full items-center justify-center gap-3 rounded-[var(--radius-control)] border border-line bg-white px-4 text-[15px] font-medium text-navy transition-colors hover:bg-surface-muted"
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
          {problem && <p role="alert" className="mt-3 text-center text-sm text-[var(--danger)]">{problem}</p>}
          <p className="mt-3 text-center text-xs text-muted">Helm reads your Google Calendar so your plan sits beside your day.</p>

          {process.env.NEXT_PUBLIC_E2E === "1" && (
            <form onSubmit={testSignIn} className="mt-8 space-y-2 border-t border-line pt-5">
              <input name="email" aria-label="Email" placeholder="Email"
                className="h-11 w-full rounded-[var(--radius-control)] border border-line bg-white px-3 text-sm text-navy placeholder:text-muted" />
              <input name="password" type="password" aria-label="Password" placeholder="Password"
                className="h-11 w-full rounded-[var(--radius-control)] border border-line bg-white px-3 text-sm text-navy placeholder:text-muted" />
              <button className="h-11 w-full rounded-[var(--radius-control)] border border-line bg-white px-4 text-sm font-medium text-navy">
                Test sign-in
              </button>
            </form>
          )}
        </div>
      </section>

      <aside className="hidden p-4 lg:block">
        <Lighthouse fill className="h-full w-full overflow-hidden rounded-[var(--radius-panel)]" />
      </aside>
    </main>
  );
}
