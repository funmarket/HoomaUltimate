/** BrowserRouter's app-history index is zero on a fresh or full-document entry. */
export function canPopAppHistory(index: unknown): boolean {
  return typeof index === "number" && Number.isSafeInteger(index) && index > 0;
}
