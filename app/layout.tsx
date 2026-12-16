import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Helm",
  description: "Set your course.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Helm", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#F5F7FA",
  colorScheme: "light", // <meta name="color-scheme" content="light">: native controls stay light in OS dark mode
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-dvh font-sans antialiased">{children}</body>
    </html>
  );
}
