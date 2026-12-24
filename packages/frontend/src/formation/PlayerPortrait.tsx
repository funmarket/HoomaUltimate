import { useState } from "react";
import { useHoomaFrontend } from "../context";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";

export type FormationPlayer = {
  readonly name: string;
  readonly photoUrl?: string | null | undefined;
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** The player's profile photo, or their initials when there is none or it does not load. */
export function PlayerPortrait({ player }: { readonly player: FormationPlayer }) {
  const { transport } = useHoomaFrontend();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const photoUrl = player.photoUrl || null;
  if (photoUrl && failedUrl !== photoUrl) {
    return (
      <img
        src={resolveCanonicalUserPhotoUrl(photoUrl, transport.baseUrl) ?? undefined}
        alt=""
        onError={() => setFailedUrl(photoUrl)}
      />
    );
  }
  return <>{initials(player.name)}</>;
}
