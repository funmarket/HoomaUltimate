import type { PublicEvent } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { lazyWithReload } from "@hooma/ui/lazy";
import { Suspense, useMemo, useState, type ReactNode } from "react";
import { groupMatchPins } from "./play-map-pins";
import { PlayMatchPopup } from "./PlayMatchPopup";
import "./play-match-popup.css";

const MatchPinsMap = lazyWithReload(() =>
  import("../maps/MatchPinsMap").then((module) => ({ default: module.MatchPinsMap })),
);

/** The listed games on a map; a tapped pin opens its games on the map. */
export function PlayMatchMap({
  matches,
  signedIn,
  renderMatch,
}: {
  readonly matches: readonly PublicEvent[];
  readonly signedIn: boolean;
  /** The usual card, for when the map cannot load. */
  readonly renderMatch: (match: PublicEvent) => ReactNode;
}) {
  const { t } = useHoomaTranslation("play");
  const [picked, setPicked] = useState("");
  const [failed, setFailed] = useState(false);
  const grouped = useMemo(() => groupMatchPins(matches), [matches]);
  const pins = useMemo(
    () =>
      grouped.map((pin) => ({
        ...pin,
        count: pin.matches.length,
        label: pin.matches.map((match) => match.title).join(", "),
      })),
    [grouped],
  );
  const selected = pins.find((pin) => pin.key === picked);

  // Without a map there is nothing to tap, so every game stays in reach.
  if (failed)
    return (
      <>
        <p className="play-mine-empty" role="alert">
          {t("mapUnavailable")}
        </p>
        <div className="play-match-list">{matches.map(renderMatch)}</div>
      </>
    );
  if (!pins.length) return <p className="play-mine-empty">{t("noMapGames")}</p>;

  return (
    <Suspense fallback={<div className="play-state panel">{t("loadingGames")}</div>}>
      <MatchPinsMap
        pins={pins}
        selected={selected?.key ?? ""}
        label={t("gamesMap")}
        onSelect={setPicked}
        onFail={() => setFailed(true)}
      >
        {selected ? (
          <PlayMatchPopup
            key={selected.key}
            matches={selected.matches}
            approximate={selected.approximate}
            signedIn={signedIn}
            onClose={() => setPicked("")}
          />
        ) : null}
      </MatchPinsMap>
    </Suspense>
  );
}
