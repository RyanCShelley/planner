"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { IN_APP } from "@/lib/app-shell";
import { createClient } from "@/lib/supabase/client";

/** On the website proxy.ts sends signed-out visitors to sign-in. The iPhone app has no server, so it checks here. */
export function AppGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [ready, setReady] = useState(!IN_APP);
  useEffect(() => {
    if (!IN_APP) return;
    const { data } = createClient().auth.onAuthStateChange((_event, session) => {
      setReady(!!session);
      if (!session) router.replace("/login");
    });
    return () => data.subscription.unsubscribe();
  }, [router]);
  return ready ? children : null;
}
