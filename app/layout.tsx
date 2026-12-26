import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "helm.",
  description: "Set your course.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "helm.", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#F4F7FB",
  colorScheme: "light", // <meta name="color-scheme" content="light">: native controls stay light in OS dark mode
  width: "device-width",
  initialScale: 1,
  // iOS zooms in when a field under 16px gets focus, and a home-screen app never zooms back out: the "jumpy" screen.
  // maximum-scale=1 stops that focus zoom; iOS still lets you pinch to zoom (it ignores this for pinches).
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-dvh font-sans antialiased">{children}</body>
    </html>
  );
}
