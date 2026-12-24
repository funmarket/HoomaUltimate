import { FOOTBALL_FORMAT_PLAYER_COUNTS } from "@hooma/contracts";
import { nowCardLocale } from "../discovery/NowCardPresentation";
import { detectDeviceTimezone } from "../time/device-timezone";
import type { TeamsText } from "../teams/use-teams-text";
import type { TournamentDetail, TournamentSummary } from "@hooma/contracts/tournaments";

export function formatLabel(t: TeamsText, format: TournamentSummary["format"]): string {
  return t("teamSize", { count: FOOTBALL_FORMAT_PLAYER_COUNTS[format] });
}

export function statusLabel(t: TeamsText, status: TournamentSummary["status"]): string {
  const keys = {
    REGISTRATION_OPEN: "statusRegistration",
    IN_PROGRESS: "statusRunning",
    COMPLETED: "statusFinished",
    CANCELLED: "statusCancelled",
  } as const;
  return t(keys[status]);
}

export function statusTone(status: TournamentSummary["status"]): "accent" | "gold" | "neutral" {
  if (status === "REGISTRATION_OPEN") return "accent";
  return status === "IN_PROGRESS" ? "gold" : "neutral";
}

/** "Final", "Semifinals", "Quarterfinals", then "Round n" counted from the first round. */
export function roundLabel(t: TeamsText, round: number, totalRounds: number): string {
  const fromEnd = totalRounds - round;
  if (fromEnd === 0) return t("roundFinal");
  if (fromEnd === 1) return t("roundSemifinals");
  if (fromEnd === 2) return t("roundQuarterfinals");
  return t("roundNamed", { number: round });
}

export function groupRounds(matches: TournamentDetail["matches"]) {
  const rounds = new Map<number, TournamentDetail["matches"]>();
  for (const match of matches) rounds.set(match.round, [...(rounds.get(match.round) ?? []), match]);
  return [...rounds.entries()].sort(([a], [b]) => a - b);
}

/** The round to show first: the earliest with a match still to play, otherwise the last. */
export function currentRound(rounds: ReturnType<typeof groupRounds>): number {
  const open = rounds.find(([, matches]) => matches.some((match) => !match.completedAt));
  return open ? open[0] : (rounds.at(-1)?.[0] ?? 1);
}

/** Dates read in the interface language; English keeps the device's own regional format. */
export function dateLocale(language: string): string | undefined {
  return language === "en" ? undefined : nowCardLocale(language);
}

/**
 * The viewer's device zone: the single clock every Tournament time is entered in and shown in. When the device
 * reports no zone, UTC is used only as a labelled display fallback; no geographic zone is ever invented.
 */
export function viewerTimeZone(): { readonly zone: string; readonly known: boolean } {
  const detected = detectDeviceTimezone();
  return detected.kind === "detected"
    ? { zone: detected.timezone, known: true }
    : { zone: "UTC", known: false };
}

/** A stored instant as the viewer's device clock shows it. The stored UTC instant is never altered. */
export function formatKickoff(iso: string, language: string): string {
  const { zone, known } = viewerTimeZone();
  const text = new Intl.DateTimeFormat(dateLocale(language), {
    timeZone: zone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
  return known ? text : `${text} UTC`;
}

/** A League's rounds are matchdays; a knockout's rounds are named from the final backwards. */
export function fixtureRoundLabel(
  t: TeamsText,
  round: number,
  totalRounds: number,
  competition: "KNOCKOUT" | "LEAGUE",
): string {
  return competition === "LEAGUE"
    ? t("matchdayNamed", { number: round })
    : roundLabel(t, round, totalRounds);
}

/** The competition's name as the screens show it. */
export function competitionLabel(t: TeamsText, competition: "KNOCKOUT" | "LEAGUE"): string {
  return t(competition === "LEAGUE" ? "league" : "knockout");
}
