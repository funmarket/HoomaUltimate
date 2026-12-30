import { footballFormatLabel } from "@hooma/contracts";
import type { PublicTeamFixture } from "@hooma/contracts/team-games";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { TeamMatchCard } from "@hooma/ui/team";
import { Link } from "react-router-dom";
import { StreamPlayer } from "../arena/live/StreamPlayer";
import { publicFixtureHref } from "./public-team-fixtures";
import { useTeamsText } from "./use-teams-text";

const statusLabels = {
  PENDING: "challengePending",
  ACCEPTED: "challengeAccepted",
  DECLINED: "challengeDeclined",
  SCHEDULING: "gameScheduling",
  CONFIRMED: "gameConfirmed",
  COMPLETED: "gameCompleted",
  CANCELLED: "challengeCancelled",
  ABANDONED: "gameAbandoned",
} as const;

export function PublicTeamFixtureCard({
  fixture,
  link = true,
  player = false,
}: {
  readonly fixture: PublicTeamFixture;
  readonly link?: boolean;
  readonly player?: boolean;
}) {
  const { t, language } = useHoomaTranslation("common");
  const teamsText = useTeamsText();
  const { home, away, tournament, stream } = fixture;
  const score = fixture.score ?? fixture.unofficialScore;
  const who = [home?.name, away?.name].filter(Boolean).join(" · ") || t("arenaLabels.teams");
  const round = tournament ? t("arenaLabels.teamFixtureRound", { round: tournament.round }) : null;
  return (
    <div>
      <TeamMatchCard
        {...(tournament ? { eyebrow: `${tournament.name} · ${round}` } : {})}
        statusLabel={teamsText(statusLabels[fixture.status])}
        home={home}
        away={away}
        homeHref={home ? `/teams/${encodeURIComponent(home.id)}` : undefined}
        awayHref={away ? `/teams/${encodeURIComponent(away.id)}` : undefined}
        openLabel={t("arenaLabels.teamUnavailable")}
        dateLabel={
          fixture.startsAt
            ? new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }).format(
                new Date(fixture.startsAt),
              )
            : teamsText("timeLater")
        }
        formatLabel={footballFormatLabel(fixture.format)}
        scoreboardSupplement={
          fixture.unofficialScore ? <p>{teamsText("gameUnofficialResult")}</p> : null
        }
        {...(score ? { centerLabel: `${score.home} : ${score.away}`, scoreVisible: true } : {})}
      >
        {link ? <Link to={publicFixtureHref(fixture)}>{t("arenaLabels.openFixture")}</Link> : null}
      </TeamMatchCard>
      {player && stream ? (
        <StreamPlayer
          link={stream}
          who={who}
          watchLabel={t("arenaLabels.watchFixture", { name: who })}
          playerTitle={t("arenaLabels.fixturePlayerTitle", { name: who })}
        />
      ) : null}
    </div>
  );
}
