import type { NextConfig } from "next";

// On Vercel, /api/* is served by the Python function in api/index.py (see vercel.json).
// Locally and in tests the FastAPI app runs separately (npm run api) and is proxied here.
const apiUrl = process.env.API_URL ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8000" : null);

/**
 * Content Security Policy. Everything loads from this site or from Supabase (data, realtime, attachment
 * images). Google sign-in is a full-page redirect, so it needs no entry here. Inline scripts stay allowed
 * because Next.js inlines its bootstrap; the policy still blocks scripts from any other origin, plugins,
 * <base> tricks, and other sites framing Helm (clickjacking).
 */
export function contentSecurityPolicy(env: Record<string, string | undefined> = process.env): string {
  const supabase = env.NEXT_PUBLIC_SUPABASE_URL ? new URL(env.NEXT_PUBLIC_SUPABASE_URL).origin : "";
  const realtime = supabase.replace(/^http/, "ws");
  const dev = env.NODE_ENV === "development";
  // Vercel's preview toolbar (comments on preview deploys only).
  const toolbar = env.VERCEL_ENV === "preview" ? "https://vercel.live" : "";
  const list = (...xs: string[]) => xs.filter(Boolean).join(" ");
  return [
    `default-src 'self'`,
    `script-src ${list("'self'", "'unsafe-inline'", dev ? "'unsafe-eval'" : "", toolbar)}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src ${list("'self'", "data:", "blob:", supabase, toolbar)}`,
    `font-src 'self' data:`,
    `connect-src ${list("'self'", supabase, realtime, toolbar, toolbar && "wss://ws-us3.pusher.com")}`,
    `media-src ${list("'self'", "blob:", supabase)}`,
    `frame-src ${list("'self'", toolbar)}`,
    `worker-src 'self'`,
    `manifest-src 'self'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy() },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Voice capture needs the microphone and photo capture the camera; nothing needs location, payments or USB.
  { key: "Permissions-Policy", value: "camera=(self), geolocation=(), microphone=(self), payment=(), usb=()" },
];

// The iPhone app: plain files, no server (scripts/build-app.mjs runs this from a copy one folder down).
const appConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  turbopack: { root: `${process.cwd()}/..` },
};

const nextConfig: NextConfig =
  process.env.NEXT_PUBLIC_HELM_APP === "1"
    ? appConfig
    : {
        async rewrites() {
          return apiUrl ? [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }] : [];
        },
        async headers() {
          return [{ source: "/:path*", headers: securityHeaders }];
        },
      };

export default nextConfig;
