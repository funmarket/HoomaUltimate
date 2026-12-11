import { useCallback, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";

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

/** Marks a section entry the dashboard pushed, so returning is a real history step back. */
interface SectionState {
  readonly pitchManageFromDashboard?: boolean;
}

/**
 * The open management section lives in the URL (`?section=`) and is owned by the HOOMA router, so
 * the browser and Telegram back controls (`navigate(-1)`) both return to the dashboard and a
 * section can be opened directly. The history is always [dashboard, section]: opening from the
 * dashboard pushes one entry, switching section replaces it, and returning pops that entry when
 * the dashboard pushed it (a deep link has nothing to pop, so the dashboard replaces it). Opening
 * and returning therefore never stack repeated dashboard/section entries.
 */
export function usePitchManageSection(placeId: string) {
  const navigate = useNavigate();
  const location = useLocation();
  const section = parsePitchManageSection(location.search);
  const pushedByDashboard =
    (location.state as SectionState | null)?.pitchManageFromDashboard === true;
  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [section]);
  const open = useCallback(
    (next: PitchManageSection | null) => {
      if (next) {
        navigate(pitchManageHref(placeId, next), {
          replace: section !== null,
          // Switching keeps the entry's origin: only a section the dashboard opened has a
          // dashboard entry behind it.
          state: {
            pitchManageFromDashboard: section === null || pushedByDashboard,
          } satisfies SectionState,
        });
      } else if (pushedByDashboard) {
        navigate(-1);
      } else {
        navigate(pitchManageHref(placeId), { replace: true });
      }
    },
    [navigate, placeId, pushedByDashboard, section],
  );
  return { section, open };
}
