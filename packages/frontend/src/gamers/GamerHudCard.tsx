import { useHoomaFrontend } from "../context";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import type { GamerGame } from "@hooma/contracts/gamers";
import { SportingHudPortrait } from "../ui/SportingHudPortrait";
import { SportingHudRail } from "../ui/SportingHudRail";
import { useWhistleDisclosure } from "../whistle/WhistleDisclosure";
import { useIdentityScope } from "../identity-scope";
import { GamerWhistlePanel } from "./GamerWhistlePanel";

export type GamerHudPlayer = {
  readonly id: string;
  readonly handle: string;
  readonly openToChallenge: boolean;
  readonly presentation: {
    readonly username: string;
    readonly displayName: string;
    readonly photoUrl: string | null;
  };
};

export function GamerHudCard({
  player,
  game,
  isOwn = false,
  challengeLabel,
  challengeDisabled = false,
  whistleDisabled = false,
  onChallenge,
  canOpenWhistle,
}: {
  readonly player: GamerHudPlayer;
  readonly game: Pick<GamerGame, "id" | "slug" | "name">;
  readonly isOwn?: boolean;
  readonly challengeLabel: string;
  readonly challengeDisabled?: boolean;
  readonly whistleDisabled?: boolean;
  readonly onChallenge: () => void;
  readonly canOpenWhistle: () => boolean;
}) {
  const { transport } = useHoomaFrontend();
  const account = useIdentityScope();
  const { open, id, trigger, toggle, close } = useWhistleDisclosure(
    JSON.stringify([account, player.id]),
  );
  const whistleOpen = open && player.openToChallenge;
  return (
    <article className="gamer-challenger-card">
      <SportingHudRail label="PLAYER PROFILE" className="gamer-card-hud-rail" />
      <div className="gamer-card-profile-content">
        <SportingHudPortrait
          panelClass="gamer-card-portrait-panel"
          portraitClass="gamer-avatar"
          photoUrl={resolveCanonicalUserPhotoUrl(player.presentation.photoUrl, transport.baseUrl)}
          fallback={player.presentation.displayName.slice(0, 1).toUpperCase()}
        >
          <span className={player.openToChallenge ? "gamer-open-badge" : "gamer-closed-badge"}>
            {player.openToChallenge ? "OPEN TO CHALLENGE" : "NOT OPEN TO CHALLENGE"}
          </span>
        </SportingHudPortrait>
        <div className="gamer-challenger-copy">
          <div className="gamer-challenger-heading">
            <span className="gamer-card-game-label">GAME · {game.name}</span>
            {isOwn ? <small>YOUR PROFILE</small> : null}
          </div>
          <div className="gamer-card-handle-block">
            <span>GAMER TAG</span>
            <p className="gamer-handle">{player.handle}</p>
          </div>
          <div className="gamer-card-identity-block">
            <span>HOOMA ID</span>
            <h3>{player.presentation.displayName}</h3>
            <p className="muted">@{player.presentation.username}</p>
          </div>
          <div className="gamer-card-signal" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
      </div>
      {!isOwn ? (
        <>
          <div className="gamer-card-actions">
            <button
              className={`gamer-whistle-button${whistleOpen ? " active" : ""}`}
              type="button"
              ref={trigger}
              onClick={() => toggle(canOpenWhistle)}
              aria-expanded={whistleOpen}
              aria-controls={whistleOpen ? id : undefined}
              disabled={whistleDisabled || !player.openToChallenge}
            >
              WHISTLE
            </button>
            <button
              className="button gamer-challenge-button"
              type="button"
              onClick={onChallenge}
              disabled={challengeDisabled || !player.openToChallenge}
            >
              {player.openToChallenge ? challengeLabel : "Not open"}
            </button>
          </div>
          {whistleOpen ? (
            <GamerWhistlePanel
              otherProfileId={player.id}
              recipientName={player.presentation.displayName}
              id={id}
              onClose={close}
            />
          ) : null}
        </>
      ) : null}
    </article>
  );
}
