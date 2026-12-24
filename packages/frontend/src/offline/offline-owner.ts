/**
 * Whose training this phone may start without a signal: the id of the last account HOOMA itself
 * confirmed here. Nothing else about the account is kept, and it opens nothing but training.
 */
const KEY = "hooma-offline-owner";

export function readOfflineOwner(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function keepOfflineOwner(accountId: string | null): void {
  try {
    if (accountId) localStorage.setItem(KEY, accountId);
    else localStorage.removeItem(KEY);
  } catch {
    /* Storage is blocked: training then needs a signal to start. */
  }
}
