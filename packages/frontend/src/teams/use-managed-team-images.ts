import { useEffect, useState } from "react";
import { useHoomaFrontend } from "../context";

const PUBLIC_CONTENT_PREFIX = "/api/public/v1/teams/";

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
 * Private-Community Teams hide their images from the public route, and an <img> cannot carry
 * session headers, so managed Teams load their own images through the authorized route as blobs.
 * Object URLs are revoked when the Teams, account or page change.
 */
export function useManagedTeamImages(
  teams: readonly ImageSource[],
  managedIds: ReadonlySet<string>,
): ReadonlyMap<string, ManagedTeamImages> {
  const { api } = useHoomaFrontend();
  const [images, setImages] = useState<ReadonlyMap<string, ManagedTeamImages>>(new Map());
  const key = teams
    .filter((team) => managedIds.has(team.id))
    .map((team) => `${team.id}|${team.badgeUrl ?? ""}|${team.bannerUrl ?? ""}`)
    .join(",");

  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    setImages(new Map());
    const wanted = teams.filter((team) => managedIds.has(team.id));
    void Promise.all(
      wanted.map(async (team) => {
        const entry: { badgeUrl?: string; bannerUrl?: string } = {};
        for (const slot of ["badge", "banner"] as const) {
          const source = slot === "badge" ? team.badgeUrl : team.bannerUrl;
          if (!source?.startsWith(PUBLIC_CONTENT_PREFIX)) continue;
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
