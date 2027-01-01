import { useLayoutEffect } from "react";

let screens = 0;
let fullScreens = 0;
let opener: HTMLElement | null = null;

/**
 * Marks that a step flow fills the app below its top bar. The shell then keeps the bar in view and
 * hides the page underneath, so nothing there can be reached (see play-steps.css and account.css).
 * Focus goes back to the control that opened the flow; hiding the page would otherwise lose it.
 */
export function useFlowScreen(active: boolean, fullScreen = false): void {
  useLayoutEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    if (root.dataset.stepFlow === undefined) {
      const focused = document.activeElement;
      opener = focused instanceof HTMLElement ? focused : null;
    }
    screens += 1;
    if (fullScreen) fullScreens += 1;
    root.dataset.stepFlow = fullScreens ? "full" : "";
    return () => {
      screens -= 1;
      if (fullScreen) fullScreens -= 1;
      // The opening screen hands over to the flow in one commit; only a real close ends here.
      queueMicrotask(() => {
        if (root.dataset.stepFlow === undefined) return;
        if (screens) {
          root.dataset.stepFlow = fullScreens ? "full" : "";
          return;
        }
        delete root.dataset.stepFlow;
        opener?.focus({ preventScroll: true });
        opener = null;
      });
    };
  }, [active, fullScreen]);
}
