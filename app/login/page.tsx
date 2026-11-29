"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function signInWithGoogle() {
    setErrorMsg(null);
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

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setLoading(true);
    setErrorMsg(null);
    setMessage(null);
    const supabase = createClient();

    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMsg(error.message);
        } else {
          window.location.href = "/inbox";
        }
      } else {
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
        });
        if (error) {
          setErrorMsg(error.message);
        } else {
          setMessage("Check your email to confirm your account.");
        }
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPassword() {
    if (!email.trim()) {
      setErrorMsg("Enter your email above first.");
      return;
    }
    setErrorMsg(null);
    setMessage(null);
    const { error } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback`,
    });
    if (error) setErrorMsg(error.message);
    else setMessage("Password reset link sent to your email.");
  }

  return (
    <main
      className="relative grid min-h-dvh place-items-center bg-[#0B2436] bg-cover bg-center p-5"
      style={{ backgroundImage: "url('/brand/ocean-banner.png')" }}
    >
      {/* Subtle dark vignette for crisp card contrast */}
      <div className="pointer-events-none absolute inset-0 bg-[#071826]/30" />

      <div className="relative z-10 w-full max-w-[420px] rounded-[24px] bg-[#FAF6EF] px-8 py-9 shadow-[0_24px_70px_rgba(7,24,38,0.48)] sm:px-10 sm:py-10">
        {/* Brand Emblem + Wordmark */}
        <div className="flex flex-col items-center text-center">
          <div className="flex items-center justify-center gap-3">
            <svg viewBox="0 0 110 74" className="h-[52px] w-[76px]" aria-hidden>
              <defs>
                <radialGradient id="helm-sunrise" cx="50%" cy="62%" r="52%">
                  <stop offset="0%" stopColor="#FFF4CC" />
                  <stop offset="45%" stopColor="#E4B558" />
                  <stop offset="100%" stopColor="#B68B42" stopOpacity="0" />
                </radialGradient>
              </defs>
              {/* Warm sunrise glow inside arch */}
              <circle cx="55" cy="48" r="22" fill="url(#helm-sunrise)" />
              {/* Wheel arch & spokes */}
              <g fill="none" stroke="#0B2436" strokeWidth="4.6" strokeLinecap="round">
                <path d="M27 52 A28 28 0 0 1 83 52" />
                <path d="M55 10 V23" />
                <path d="M25 22 L34 31" />
                <path d="M85 22 L76 31" />
                <path d="M14 48 H27" />
                <path d="M83 48 H96" />
              </g>
              {/* Spoke end caps */}
              <g fill="#0B2436">
                <circle cx="55" cy="9" r="3.6" />
                <circle cx="24" cy="21" r="3.4" />
                <circle cx="86" cy="21" r="3.4" />
                <circle cx="13" cy="48" r="3.2" />
                <circle cx="97" cy="48" r="3.2" />
              </g>
              {/* Inner golden star */}
              <path
                d="M55 31 L58 43 L68 46 L58 49 L55 58 L52 49 L42 46 L52 43 Z"
                fill="#FFFFFF"
                stroke="#D9A84E"
                strokeWidth="1.2"
              />
              {/* Ocean waves */}
              <path
                d="M8 58 Q26 48 44 57 T80 55 T102 58"
                fill="none"
                stroke="#0B2436"
                strokeWidth="4.8"
                strokeLinecap="round"
              />
              <path
                d="M18 67 Q38 60 56 66 T92 65"
                fill="none"
                stroke="#0B2436"
                strokeWidth="4.2"
                strokeLinecap="round"
              />
            </svg>
            <span className="text-[42px] font-bold leading-none tracking-[-1.6px] text-[#0B2436]">Helm</span>
          </div>

          <p className="mt-4 text-[12px] font-semibold uppercase tracking-[0.16em] leading-[1.65] text-[#0B2436]">
            SMALL COURSE CORRECTIONS,
            <br />
            LIFE ON PURPOSE.
          </p>

          {/* Tapered Golden Wave Flourish */}
          <svg viewBox="0 0 180 14" className="mt-3.5 h-3.5 w-36" aria-hidden>
            <path
              d="M6 9 Q46 1 90 7 T174 4 Q134 11 90 9 T6 9 Z"
              fill="#C8A258"
            />
          </svg>
        </div>

        {/* Email & Password Form */}
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-[13px] font-semibold text-[#0B2436]">
              Email
            </label>
            <div className="relative flex items-center">
              <svg
                viewBox="0 0 24 24"
                className="pointer-events-none absolute left-3.5 size-[18px] text-[#64716D]"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.7}
              >
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="M3 7l9 6 9-6" />
              </svg>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email"
                className="w-full rounded-xl border border-[#DDD5C7] bg-[#F5F1EA] py-2.5 pl-10 pr-3.5 text-sm text-[#0B2436] outline-none transition placeholder:text-[#7B8480] focus:border-[#0B2436] focus:bg-white"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="password" className="text-[13px] font-semibold text-[#0B2436]">
                Password
              </label>
              {mode === "login" && (
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-xs font-semibold text-[#0B2436] hover:underline"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative flex items-center">
              <svg
                viewBox="0 0 24 24"
                className="pointer-events-none absolute left-3.5 size-[18px] text-[#64716D]"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.7}
              >
                <rect x="5" y="11" width="14" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
              <input
                id="password"
                name="password"
                type={showPw ? "text" : "password"}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-[#DDD5C7] bg-[#F5F1EA] py-2.5 pl-10 pr-10 text-sm text-[#0B2436] outline-none transition placeholder:text-[#7B8480] focus:border-[#0B2436] focus:bg-white"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? "Hide password" : "Show password"}
                className="absolute right-3 text-[#64716D] hover:text-[#0B2436]"
              >
                <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth={1.7}>
                  <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </button>
            </div>
          </div>

          {errorMsg && <p className="rounded-lg bg-[#FCF2EF] px-3 py-2 text-xs text-[#B4422D]">{errorMsg}</p>}
          {message && <p className="rounded-lg bg-[#EAF1EF] px-3 py-2 text-xs text-[#1F4D45]">{message}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#0B2436] py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-[#13364F] disabled:opacity-50"
          >
            {loading ? "Signing in…" : mode === "login" ? "Log In" : "Sign Up"}
          </button>
        </form>

        {/* OR Divider */}
        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-[#E4DDD0]" />
          <span className="text-[11px] font-medium uppercase tracking-wider text-[#8C877E]">OR</span>
          <div className="h-px flex-1 bg-[#E4DDD0]" />
        </div>

        {/* Continue with Google */}
        <button
          type="button"
          onClick={signInWithGoogle}
          className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[#DDD5C7] bg-[#F7F3EC] py-2.5 text-sm font-semibold text-[#0B2436] transition hover:bg-white"
        >
          <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden>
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

        {/* Sign Up / Log In Footer Toggle */}
        <p className="mt-6 text-center text-[13px] text-[#5C6460]">
          {mode === "login" ? (
            <>
              Don&apos;t have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setErrorMsg(null);
                  setMessage(null);
                }}
                className="font-semibold text-[#0B2436] hover:underline"
              >
                Sign Up
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setErrorMsg(null);
                  setMessage(null);
                }}
                className="font-semibold text-[#0B2436] hover:underline"
              >
                Log In
              </button>
            </>
          )}
        </p>
      </div>
    </main>
  );
}
