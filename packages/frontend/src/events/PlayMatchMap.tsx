import type { PublicEvent } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { lazyWithReload } from "@hooma/ui/lazy";
import { Suspense, useMemo, useState, type ReactNode } from "react";
import { groupMatchPins } from "./play-map-pins";

const MatchPinsMap = lazyWithReload(() =>
  import("../maps/MatchPinsMap").then((module) => ({ default: module.MatchPinsMap })),
);

/** The listed games on a map; the games at the tapped pin show under it as their usual cards. */
export function PlayMatchMap({
  matches,
  renderMatch,
}: {
  readonly matches: readonly PublicEvent[];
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
  const selected = pins.find((pin) => pin.key === picked) ?? pins[0];
  // Without a map there is nothing to tap, so every game stays in reach.
  const shown = failed ? matches : (selected?.matches ?? []);

  return (
    <>
      {failed ? (
        <p className="play-mine-empty" role="alert">
          {t("mapUnavailable")}
        </p>
      ) : selected ? (
        <Suspense fallback={<div className="play-state panel">{t("loadingGames")}</div>}>
          <MatchPinsMap
            pins={pins}
            selected={selected.key}
            label={t("gamesMap")}
            onSelect={setPicked}
            onFail={() => setFailed(true)}
          />
        </Suspense>
      ) : (
        <p className="play-mine-empty">{t("noMapGames")}</p>
      )}
      {!failed && selected?.approximate ? (
        <p className="play-hint">{t("approximateArea")}</p>
      ) : null}
      {shown.length ? <div className="play-match-list">{shown.map(renderMatch)}</div> : null}
    </>
  );
}
