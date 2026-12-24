import type { TournamentMatch } from "@hooma/contracts/tournaments";
import { TeamBadge } from "@hooma/ui/team";
import { useState, type FormEvent } from "react";
import { PlayNumber } from "../events/PlayStepper";
import "../events/play-theme.css";
import { useTeamsText } from "../teams/use-teams-text";
import "./tournament-result.css";

export type Scores = [number, number, number | null, number | null];
export type FixtureSide = { id: string; name: string; badgeUrl: string | null };

/** Records a first result, or (with `correcting`) an authorized correction that needs a reason. */
export function TournamentResultForm({
  match,
  home,
  away,
  league,
  correcting,
  busy,
  error,
  onSave,
}: {
  match: TournamentMatch;
  home: FixtureSide;
  away: FixtureSide;
  /** A league has no shootout: a level score is a confirmed draw with no winner. */
  league: boolean;
  correcting: boolean;
  busy: boolean;
  error: string;
  onSave: (scores: Scores, reason: string | null) => Promise<boolean>;
}) {
  const t = useTeamsText();
  const [homeScore, setHomeScore] = useState(String(match.homeScore ?? 0));
  const [awayScore, setAwayScore] = useState(String(match.awayScore ?? 0));
  const [homePens, setHomePens] = useState(String(match.homePenalties ?? ""));
  const [awayPens, setAwayPens] = useState(String(match.awayPenalties ?? ""));
  const [reason, setReason] = useState("");
  const level = homeScore === awayScore && homeScore !== "";
  // Penalties exist only in a knockout; a league draw is recorded as a level score.
  const shootout = level && !league;
  const penaltiesValid =
    !shootout || (homePens !== "" && awayPens !== "" && Number(homePens) !== Number(awayPens));
  const changed =
    Number(homeScore) !== match.homeScore ||
    Number(awayScore) !== match.awayScore ||
    (shootout &&
      (Number(homePens) !== match.homePenalties || Number(awayPens) !== match.awayPenalties)) ||
    (!shootout && match.homePenalties !== null);

  function submit(event: FormEvent) {
    event.preventDefault();
    void onSave(
      [
        Number(homeScore),
        Number(awayScore),
        shootout ? Number(homePens) : null,
        shootout ? Number(awayPens) : null,
      ],
      correcting ? reason.trim() : null,
    );
  }

  const row = (
    side: FixtureSide,
    label: string,
    value: string,
    onChange: (value: string) => void,
    blank?: number,
  ) => (
    <div className="tournament-result__side">
      <TeamBadge name={side.name} src={side.badgeUrl} className="tournament-result__crest" />
      <strong dir="auto">{side.name}</strong>
      <PlayNumber
        label={label}
        min={0}
        max={99}
        {...(blank !== undefined && { blank })}
        required
        value={value}
        onChange={onChange}
      />
    </div>
  );

  return (
    <form className="play-form tournament-result" onSubmit={submit}>
      {row(home, home.name, homeScore, setHomeScore)}
      {row(away, away.name, awayScore, setAwayScore)}
      {shootout ? (
        <fieldset className="tournament-result__penalties">
          <legend>{t("penalties")}</legend>
          {row(home, t("penaltiesOf", { team: home.name }), homePens, setHomePens, 1)}
          {row(away, t("penaltiesOf", { team: away.name }), awayPens, setAwayPens, 1)}
          <p className="play-hint">{t("penaltiesWinner")}</p>
        </fieldset>
      ) : null}
      {correcting ? (
        <label className="play-field">
          <span>{t("resultReason")}</span>
          <input
            className="play-input"
            value={reason}
            maxLength={300}
            required
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
      ) : null}
      {error ? (
        <p className="tournament-result__error" role="alert">
          {error}
        </p>
      ) : null}
      <button
        className="tournament-result__save"
        type="submit"
        disabled={busy || !penaltiesValid || (correcting && (!changed || reason.trim().length < 3))}
      >
        {t(correcting ? "resultSaveCorrection" : "resultRecord")}
      </button>
    </form>
  );
}
