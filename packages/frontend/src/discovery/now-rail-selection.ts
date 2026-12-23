/** Retain the active key or find the closest surviving neighbor in the previous order. */
export function selectNowSlide(
  activeId: string | null,
  previous: readonly { readonly id: string }[],
  current: readonly { readonly id: string }[],
): string | null {
  const liveIds = new Set(current.map(({ id }) => id));
  if (activeId && liveIds.has(activeId)) return activeId;
  const previousIndex = previous.findIndex(({ id }) => id === activeId);
  if (previousIndex >= 0) {
    for (let distance = 1; distance < previous.length; distance++) {
      for (const neighbor of [
        previous[previousIndex + distance],
        previous[previousIndex - distance],
      ]) {
        if (neighbor && liveIds.has(neighbor.id)) return neighbor.id;
      }
    }
  }
  return current[0]?.id ?? null;
}
