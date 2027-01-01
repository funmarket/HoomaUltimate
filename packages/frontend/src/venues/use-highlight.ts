import { useEffect, useRef } from "react";

/** Brings the item a notification points to into view and focus. */
export function useHighlight(highlighted: boolean) {
  const element = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!highlighted || !element.current) return;
    element.current.scrollIntoView({ block: "nearest" });
    element.current.focus({ preventScroll: true });
  }, [highlighted]);
  return element;
}
