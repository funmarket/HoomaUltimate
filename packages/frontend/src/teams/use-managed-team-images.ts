import { useEffect, useState } from "react";
import { useHoomaFrontend } from "../context";

const PUBLIC_CONTENT_PREFIX = "/api/public/v1/teams/";
const MEMBER_CONTENT_PREFIX = "/api/v1/teams/";

/** True for HOOMA-served Team image routes (public or member), false for external image URLs. */
export function isTeamMediaRoute(url: string | null | undefined): boolean {
  return Boolean(url?.startsWith(PUBLIC_CONTENT_PREFIX) || url?.startsWith(MEMBER_CONTENT_PREFIX));
}

export interface ManagedTeamImages {
  readonly badgeUrl?: string;
  readonly bannerUrl?: string;
}

interface ImageSource {
  readonly id: string;
  readonly badgeUrl: string | null;
  readonly bannerUrl: string | null;
}

/**
 * Member reads point a Team's image at the authenticated route (private-Community Teams hide it
 * from the public route, and an <img> cannot carry session headers), so those images load once as
 * blobs. Public URLs stay plain <img> sources, so nothing is requested twice. Object URLs are
 * revoked when the Teams, account or page change.
 */
export function useManagedTeamImages(
  teams: readonly ImageSource[],
): ReadonlyMap<string, ManagedTeamImages> {
  const { api } = useHoomaFrontend();
  const [images, setImages] = useState<ReadonlyMap<string, ManagedTeamImages>>(new Map());
  const key = teams
    .map((team) => `${team.id}|${team.badgeUrl ?? ""}|${team.bannerUrl ?? ""}`)
    .join(",");

  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    setImages(new Map());
    void Promise.all(
      teams.map(async (team) => {
        const entry: { badgeUrl?: string; bannerUrl?: string } = {};
        for (const slot of ["badge", "banner"] as const) {
          const source = slot === "badge" ? team.badgeUrl : team.bannerUrl;
          if (!source?.startsWith(MEMBER_CONTENT_PREFIX)) continue;
          try {
            const blob = await api.teams.identityContent(team.id, slot);
            if (!active) return null;
            const url = URL.createObjectURL(blob);
            urls.push(url);
            entry[slot === "badge" ? "badgeUrl" : "bannerUrl"] = url;
          } catch {
            // Falls back to the public URL, then to initials, like any unavailable image.
          }
        }
        return [team.id, entry] as const;
      }),
    ).then((rows) => {
      if (!active) return;
      setImages(new Map(rows.filter((row): row is NonNullable<typeof row> => row !== null)));
    });
    return () => {
      active = false;
      for (const url of urls) URL.revokeObjectURL(url);
    };
    // `key` captures the managed Teams and their image sources.
  }, [api, key]);

  return images;
}
