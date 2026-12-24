import { useEffect, useRef } from "react";

/**
 * Open overlays (sheets, dialogs) and reversible in-page steps register here so a host "back" action — the shared Web/Telegram
 * Back control — closes the topmost one before it navigates away. The stack is platform-neutral:
 * overlays know nothing about Telegram, and hosts know nothing about specific overlays.
 */
const layers: Array<() => void> = [];

function registerDismissibleLayer(dismiss: () => void): () => void {
  layers.push(dismiss);
  return () => {
    const index = layers.lastIndexOf(dismiss);
    if (index >= 0) layers.splice(index, 1);
  };
}

/** Closes the topmost open layer. Returns `false` when none is open, so the host navigates. */
export function dismissTopDismissibleLayer(): boolean {
  const top = layers[layers.length - 1];
  if (!top) return false;
  top();
  return true;
}

export function useDismissibleLayer(onDismiss: () => void, enabled = true): void {
  const latest = useRef(onDismiss);
  latest.current = onDismiss;
  useEffect(
    () => (enabled ? registerDismissibleLayer(() => latest.current()) : undefined),
    [enabled],
  );
}
