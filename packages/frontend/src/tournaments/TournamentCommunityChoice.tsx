import { useHoomaTranslation } from "@hooma/ui";
import { useState } from "react";
import { useTeamsText } from "../teams/use-teams-text";
import { useVenueOptions } from "./use-venue-options";

/** A HOOMA Community as the tournament's venue, in the same rows as the HOOMA Pitch list. */
export function TournamentCommunityChoice() {
  const [chosen, setChosen] = useState("");
  const { t: playText } = useHoomaTranslation("play");
  const t = useTeamsText();
  const { options, state, more, retry } = useVenueOptions("COMMUNITY");
  return (
    <div className="play-venue__results">
      <p className="play-hint">{t("communityVenueNote")}</p>
      <input type="hidden" name="communityId" value={chosen} />
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="play-venue__pitch"
          aria-pressed={option.id === chosen}
          onClick={() => setChosen(option.id)}
        >
          <strong dir="auto">{option.label}</strong>
        </button>
      ))}
      {state === "loading" ? (
        <p className="play-hint" role="status">
          {t("communityLoading")}
        </p>
      ) : state === "error" ? (
        <>
          <p className="play-hint" role="alert">
            {t("communityError")}
          </p>
          <button type="button" className="play-option" onClick={retry}>
            {playText("retry")}
          </button>
        </>
      ) : more ? (
        <button type="button" className="play-option" onClick={more}>
          {t("communityMore")}
        </button>
      ) : options.length === 0 ? (
        <p className="play-hint">{t("communityEmpty")}</p>
      ) : null}
    </div>
  );
}
