"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { IN_APP } from "@/lib/app-shell";
import { openCapture, openVoiceCapture, useCheckins, useItems } from "@/lib/data";
import { today } from "@/lib/dates";
import { noteLink } from "@/lib/return-today";
import { createClient } from "@/lib/supabase/client";
import { buildWidgetSnapshot, clearWidgetSnapshot, pushWidgetSnapshot } from "@/lib/widget-sync";

/**
 * Inside the Capacitor iPhone app (IN_APP === true):
 * 1. Guards unauthenticated sessions to /login (no Next.js server middleware in static export).
 * 2. Listens for iOS Home Screen & Lock Screen Quick Access Widget deep links (`app.holdthehelm.ios://...`).
 * 3. Keeps the native WidgetKit snapshot updated whenever Today's tasks or focus change.
 * On the web (IN_APP === false), renders children immediately with zero overhead.
 */
export function AppGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [ready, setReady] = useState(!IN_APP);

  useEffect(() => {
    if (!IN_APP) return;
    const { data } = createClient().auth.onAuthStateChange((event, session) => {
      setReady(Boolean(session));
      if (event === "SIGNED_OUT") {
        void clearWidgetSnapshot();
      }
      if (!session) router.replace("/login");
    });
    return () => data.subscription.unsubscribe();
  }, [router]);

  useEffect(() => {
    if (!IN_APP || !ready) return;
    let dispose: (() => void) | null = null;
    void import("@/lib/app-native").then(({ subscribeAppDeepLinks }) =>
      subscribeAppDeepLinks((target) => {
        noteLink(); // A widget chose this page: coming back must not move him to Today instead.
        router.push(target.route);
        if (target.action === "voice") {
          setTimeout(() => openVoiceCapture(), 180);
        } else if (target.action === "capture") {
          setTimeout(() => openCapture("text"), 180);
        }
      }).then((unsub) => {
        dispose = unsub;
      }),
    );
    return () => {
      dispose?.();
    };
  }, [ready, router]);

  if (!ready) return null;
  return (
    <>
      {IN_APP && <WidgetSnapshotBridge />}
      {children}
    </>
  );
}

function WidgetSnapshotBridge() {
  const t = today();
  const { items } = useItems();
  const { checkins } = useCheckins(t);
  const focus = checkins.find((c) => c.day === t)?.daily_focus ?? "";

  useEffect(() => {
    const snap = buildWidgetSnapshot({ day: t, focus, items });
    void pushWidgetSnapshot(snap);
  }, [t, focus, items]);

  return null;
}
