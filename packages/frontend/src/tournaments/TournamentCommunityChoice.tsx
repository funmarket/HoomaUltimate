import { useHoomaTranslation } from "@hooma/ui";
import { useState } from "react";
import { useTeamsText } from "../teams/use-teams-text";
import { useCommunityOptions } from "./use-community-options";

/** A HOOMA Community as the tournament's venue, in the same rows as the HOOMA Pitch list. */
export function TournamentCommunityChoice({
  saved,
}: {
  /** The HOOMA already chosen; kept even when the list does not hold it. */
  readonly saved?: { readonly id: string; readonly name: string } | undefined;
}) {
  const [chosen, setChosen] = useState(saved?.id ?? "");
  const { t: playText } = useHoomaTranslation("play");
  const t = useTeamsText();
  const { options, state, more, retry } = useCommunityOptions();
  const rows =
    saved && !options.some(({ id }) => id === saved.id)
      ? [{ id: saved.id, label: saved.name }, ...options]
      : options;
  return (
    <div className="play-venue__results">
      <p className="play-hint">{t("communityVenueNote")}</p>
      <input type="hidden" name="communityId" value={chosen} />
      {rows.map((option) => (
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
      ) : rows.length === 0 ? (
        <p className="play-hint">{t("communityEmpty")}</p>
      ) : null}
    </div>
  );
}
