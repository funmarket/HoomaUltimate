import type { PublicEvent } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { lazyWithReload } from "@hooma/ui/lazy";
import { Suspense, useMemo, useState, type ReactNode } from "react";
import { groupMatchPins } from "./play-map-pins";
import { PlayMatchPopup } from "./PlayMatchPopup";
import { useMapLocation } from "./use-map-location";
import "./play-match-popup.css";

const MatchPinsMap = lazyWithReload(() =>
  import("../maps/MatchPinsMap").then((module) => ({ default: module.MatchPinsMap })),
);

/** The listed games on a map, opened near the person; a tapped pin opens its games. */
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
  const [recentre, setRecentre] = useState(0);
  const { location, off, locate } = useMapLocation();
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
        you={location}
        youLabel={t("youAreHere")}
        locateLabel={t("myLocation")}
        recentre={recentre}
        onLocate={() => {
          setPicked("");
          setRecentre((count) => count + 1);
          void locate();
        }}
        onFail={() => setFailed(true)}
      >
        {off ? (
          <p className="play-map-note" role="alert">
            {t("locationOff")}
          </p>
        ) : null}
        {selected ? (
          <PlayMatchPopup
            key={selected.key}
            matches={selected.matches}
            approximate={selected.approximate}
            signedIn={signedIn}
            from={location ?? undefined}
            onClose={() => setPicked("")}
          />
        ) : null}
      </MatchPinsMap>
    </Suspense>
  );
}
