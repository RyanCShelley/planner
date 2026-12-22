"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * True while the viewport matches the query. Read straight from the browser on the first client render, so a page
 * opened by a link never flashes its iPhone layout on a Mac. The server can't know, so it renders `server`
 * (false by default); pass null to tell "not known yet" apart and render nothing until it is.
 */
export function useMediaQuery(query: string): boolean;
export function useMediaQuery(query: string, server: null): boolean | null;
export function useMediaQuery(query: string, server: boolean | null = false): boolean | null {
  const subscribe = useCallback((onChange: () => void) => {
    const list = window.matchMedia(query);
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => server);
}

/** A mouse or trackpad (Mac): tasks can be dragged. */
export const useFinePointer = () => useMediaQuery("(hover: hover) and (pointer: fine)");
/** A touch screen (iPhone): task rows can be swiped. */
export const useTouch = () => useMediaQuery("(pointer: coarse)");
