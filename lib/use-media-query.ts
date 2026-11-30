"use client";

import { useEffect, useState } from "react";

/** True while the viewport matches the query (false during server render). */
export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}

/** A mouse or trackpad (Mac): tasks can be dragged. */
export const useFinePointer = () => useMediaQuery("(hover: hover) and (pointer: fine)");
/** A touch screen (iPhone): task rows can be swiped. */
export const useTouch = () => useMediaQuery("(pointer: coarse)");
