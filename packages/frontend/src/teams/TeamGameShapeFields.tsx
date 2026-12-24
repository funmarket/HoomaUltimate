import { FOOTBALL_FORMATS, footballFormatLabel } from "@hooma/contracts";
import { useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import { FORMATION_PRESETS } from "../formation/formation-presets";
import type { FootballFormat } from "./team-formation-presets";
import { createTeamGameApi } from "./team-game-api";
import { shapeCode, shapeOf, withFormation, type TeamGameDraft } from "./team-game-lineup";
import { useTeamsFailure, useTeamsText } from "./use-teams-text";

/** Match size and formation above the pitch. The size is the match's own, so it changes at once. */
export function TeamGameShapeFields({
  gameId,
  format,
  draft,
  onDraft,
  onFormatChanged,
}: {
  readonly gameId: string;
  readonly format: FootballFormat;
  readonly draft: TeamGameDraft;
  readonly onDraft: (change: (current: TeamGameDraft) => TeamGameDraft) => void;
  readonly onFormatChanged: () => void;
}) {
  const t = useTeamsText();
  const failure = useTeamsFailure();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createTeamGameApi(transport), [transport]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const shape = shapeOf(draft, format);
  // A lineup brought from the Team page can have a shape that is not on this list.
  const listed =
    shape === "CUSTOM" || FORMATION_PRESETS[format].some((preset) => shapeCode(preset) === shape);

  async function changeFormat(next: FootballFormat) {
    setBusy(true);
    setError("");
    try {
      await api.changeFormat(gameId, next);
      onFormatChanged();
    } catch (reason) {
      setError(failure(reason, "gameActionFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="formation-settings">
      <div className="formation-settings__row">
        <label className="formation-settings__field">
          {t("gameMatchSize")}
          <select
            value={format}
            disabled={busy}
            onChange={(event) => void changeFormat(event.target.value as FootballFormat)}
          >
            {FOOTBALL_FORMATS.map((choice) => (
              <option key={choice} value={choice}>
                {footballFormatLabel(choice)}
              </option>
            ))}
          </select>
        </label>
        <label className="formation-settings__field">
          {t("gameFormation")}
          <select
            value={shape}
            onChange={(event) => {
              const { value } = event.target;
              onDraft((current) => withFormation(current, value, format));
            }}
          >
            {listed ? null : <option value={shape}>{shape.replaceAll("-", " - ")}</option>}
            {FORMATION_PRESETS[format].map((preset) => (
              <option key={preset.id} value={shapeCode(preset)}>
                {preset.label}
              </option>
            ))}
            <option value="CUSTOM">{t("gameCustomShape")}</option>
          </select>
        </label>
      </div>
      <p className="team-game__note">{t("gameMatchSizeNote")}</p>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
