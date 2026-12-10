import { useCallback, useEffect, useState } from "react";

export const PITCH_MANAGE_SECTIONS = [
  "reservations",
  "calendar",
  "fields",
  "pricing",
  "hours",
  "setup",
  "gallery",
  "location",
] as const;

export type PitchManageSection = (typeof PITCH_MANAGE_SECTIONS)[number];

export function parsePitchManageSection(search: string): PitchManageSection | null {
  const value = new URLSearchParams(search).get("section");
  return PITCH_MANAGE_SECTIONS.find((section) => section === value) ?? null;
}

export function pitchManageHref(placeId: string, section?: PitchManageSection): string {
  const query = `placeId=${encodeURIComponent(placeId)}`;
  return `/pitch/manage?${query}${section ? `&section=${section}` : ""}`;
}

/**
 * The open management section lives in the URL (`?section=`), so the browser and Telegram back
 * controls return to the dashboard and a section can be opened directly. History is pushed
 * in place: the already-loaded venue state is kept and nothing reloads.
 */
export function usePitchManageSection(placeId: string) {
  const [section, setSection] = useState<PitchManageSection | null>(() =>
    parsePitchManageSection(window.location.search),
  );
  useEffect(() => {
    const sync = () => setSection(parsePitchManageSection(window.location.search));
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  const open = useCallback(
    (next: PitchManageSection | null) => {
      window.history.pushState(null, "", pitchManageHref(placeId, next ?? undefined));
      setSection(next);
      document.documentElement.scrollTop = 0;
    },
    [placeId],
  );
  return { section, open };
}
