/**
 * Asks the phone to keep Arena training for when there is no signal. Called by Arena's own pages,
 * once they are quiet, so nobody who never opens Arena downloads anything. Only a built HOOMA has
 * the file; during development this does nothing.
 */
export function keepArena(): () => void {
  const built = document.querySelector('script[type="module"][src^="/assets/"]');
  if (!built || !("serviceWorker" in navigator)) return () => undefined;
  const timer = setTimeout(() => {
    navigator.serviceWorker
      .register("/hooma-offline.js", { updateViaCache: "none" })
      // Refused, for example in private browsing: HOOMA works as before, with a signal.
      .catch(() => undefined);
  }, 2000);
  return () => clearTimeout(timer);
}
