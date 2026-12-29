import { useState } from "react";
import type { ArenaStreamLink } from "@hooma/contracts/arena-live";

function address({ provider, ref }: ArenaStreamLink) {
  if (provider === "YOUTUBE")
    return `https://www.youtube-nocookie.com/embed/${ref}?autoplay=1&playsinline=1`;
  if (provider === "KICK") return `https://player.kick.com/${ref}?autoplay=true`;
  return `https://player.twitch.tv/?channel=${ref}&parent=${window.location.hostname}&autoplay=true`;
}

/**
 * The other site's own player, loaded only when asked for. Nothing of HOOMA's may sit on top of
 * it, and neither player may be drawn smaller than its owner allows.
 */
export function StreamPlayer({
  link,
  who,
  watchLabel,
  playerTitle,
}: {
  readonly link: ArenaStreamLink;
  readonly who: string;
  readonly watchLabel?: string;
  readonly playerTitle?: string;
}) {
  const [wanted, setWanted] = useState(false);
  return (
    <div className="live-player" data-provider={link.provider}>
      {wanted ? (
        <iframe
          title={playerTitle ?? `${who}, live`}
          src={address(link)}
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <button type="button" className="arena-quiet" onClick={() => setWanted(true)}>
          {watchLabel ?? `Watch ${who}`}
        </button>
      )}
    </div>
  );
}
