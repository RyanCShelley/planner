import type { Metadata } from "next";

// A private link: keep it out of search engines and don't leak it in the Referer header.
export const metadata: Metadata = {
  title: "helm. · Shared projects",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function CoachLayout({ children }: { children: React.ReactNode }) {
  return children;
}
