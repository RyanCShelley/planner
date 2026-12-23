"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The text in an edit-in-place field, following the stored value (`saved`) without ever eating what is being typed.
 * A save's own reload can land after the person has typed on; copying it in then would erase the newer words, and
 * nothing would be left to save. So while the field has focus and holds unsaved text, that text stays.
 * Set `field.current` to the element, so its focus can be checked.
 */
export function useDraft(saved: string) {
  const [draft, setDraft] = useState(saved);
  const field = useRef<HTMLElement | null>(null);
  const known = useRef(saved);

  useEffect(() => {
    const before = known.current;
    known.current = saved;
    const focused = !!field.current && document.activeElement === field.current;
    setDraft((current) => (focused && current !== before ? current : saved));
  }, [saved]);

  return { draft, setDraft, field };
}
