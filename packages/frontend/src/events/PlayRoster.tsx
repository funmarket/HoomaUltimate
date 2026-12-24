import { useState, type ComponentType } from "react";
import { useHoomaTranslation } from "@hooma/ui";
import { UserAvatar } from "@hooma/ui/media";
import type { FormationRosterPlayer } from "./api";
import { useHoomaFrontend } from "../context";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";

export type PlayerCardComponent = ComponentType<{
  readonly player: FormationRosterPlayer;
  readonly onClose: () => void;
}>;

/** Confirmed players of a Play game; tapping one opens their User Card when the host supplies it. */
export function PlayRoster({
  players,
  PlayerCard,
  going,
}: {
  readonly players: readonly FormationRosterPlayer[];
  readonly PlayerCard?: PlayerCardComponent | undefined;
  /** Players going, with the capacity when the match has one. */
  readonly going?: string;
}) {
  const { t } = useHoomaTranslation("play");
  const { transport } = useHoomaFrontend();
  const [openUserId, setOpenUserId] = useState<string | null>(null);
  const openPlayer = players.find((player) => player.userId === openUserId);
  if (!players.length) return null;
  return (
    <section className="play-panel play-roster" aria-labelledby="play-roster-title">
      <div className="play-panel__heading">
        <h2 id="play-roster-title">{t("confirmedRoster")}</h2>
        {going ? <bdi dir="ltr">{going}</bdi> : null}
      </div>
      <ul className="play-roster__list">
        {players.map((player) => {
          const name = player.presentation?.displayName ?? player.presentation?.username ?? "";
          return (
            <li key={player.userId}>
              <button
                type="button"
                className="play-roster__player"
                disabled={!PlayerCard || !player.presentation}
                onClick={() => setOpenUserId(player.userId)}
              >
                <span className="play-roster__portrait">
                  <UserAvatar
                    src={resolveCanonicalUserPhotoUrl(
                      player.presentation?.photoUrl ?? null,
                      transport.baseUrl,
                    )}
                    displayName={name}
                  />
                </span>
                <bdi>{name}</bdi>
              </button>
            </li>
          );
        })}
      </ul>
      {PlayerCard && openPlayer?.presentation ? (
        <PlayerCard player={openPlayer} onClose={() => setOpenUserId(null)} />
      ) : null}
    </section>
  );
}
