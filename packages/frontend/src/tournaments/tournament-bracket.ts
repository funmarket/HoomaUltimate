import type { TournamentDetail, TournamentMatch } from "@hooma/contracts/tournaments";
import { knockoutAdvancement, knockoutFeeder } from "@hooma/contracts/tournaments";
import type { TeamsText } from "../teams/use-teams-text";
import { roundLabel } from "./tournament-format";

/**
 * Presentation of the knockout bracket. The topology is the server's own: a winner of (round, n) moves to
 * (round + 1, ceil(n / 2)), on the home side when n is odd. Nothing here decides a winner; an advancement is
 * shown only when the server has recorded `winnerEntryId` (a bye has one, and it is not a played match).
 */

export type Entries = ReadonlyMap<string, TournamentDetail["entries"][number]>;
export type Side = "home" | "away";
export type MatchKind = "bye" | "played" | "ready" | "awaiting";

export const CARD_WIDTH = 184;
export const CARD_HEIGHT = 124;
const COLUMN_GAP = 36;
const SLOT_GAP = 18;
const SLOT_HEIGHT = CARD_HEIGHT + SLOT_GAP;

export function totalRoundsOf(matches: readonly TournamentMatch[]): number {
  return matches.reduce((most, match) => Math.max(most, match.round), 0);
}

export function nextRoundOf(round: number, totalRounds: number): number | null {
  return round < totalRounds ? round + 1 : null;
}

/** A bye is completed without a score; a played match has both scores; "ready" has both entries. */
export function matchKind(match: TournamentMatch): MatchKind {
  if (match.homeScore !== null && match.awayScore !== null) return "played";
  if (match.completedAt !== null && match.winnerEntryId !== null) return "bye";
  if (match.homeEntryId !== null && match.awayEntryId !== null) return "ready";
  return "awaiting";
}

export function matchStatus(
  t: TeamsText,
  match: TournamentMatch,
  kind: MatchKind,
): { label: string; tone: "accent" | "gold" | "neutral" } {
  if (kind === "bye") return { label: t("matchBye"), tone: "neutral" };
  if (kind === "played") return { label: t("matchFullTime"), tone: "accent" };
  if (kind === "ready") {
    return match.scheduledAt
      ? { label: t("matchScheduled"), tone: "gold" }
      : { label: t("matchToSchedule"), tone: "gold" };
  }
  return { label: t("matchAwaiting"), tone: "neutral" };
}

/** The diagram to draw, or null while no draw exists (registration), when the page shows the registration status. */
export function drawnLayout(matches: readonly TournamentMatch[]): BracketLayout | null {
  return matches.length > 0 ? bracketLayout(matches) : null;
}

/** Fixture title for a node: "Semifinal 1", "Quarterfinal 3", "Final". */
export function matchTitle(t: TeamsText, match: TournamentMatch, totalRounds: number): string {
  const fromEnd = totalRounds - match.round;
  if (fromEnd === 0) return t("roundFinal");
  if (fromEnd === 1) return t("semifinalNamed", { number: match.position });
  if (fromEnd === 2) return t("quarterfinalNamed", { number: match.position });
  return `${t("roundNamed", { number: match.round })} · ${match.position}`;
}

/**
 * The official penalty shootout of a played match, stated unambiguously: the regulation score is
 * separate, the shootout is shown home–away, and the canonical winner is named in words.
 */
export function shootoutOf(
  t: TeamsText,
  match: TournamentMatch,
  entries: Entries,
): { score: string; statement: string } | null {
  if (matchKind(match) !== "played") return null;
  const { homePenalties: home, awayPenalties: away } = match;
  if (home === null || away === null) return null;
  const winnerEntry = match.winnerEntryId ? entries.get(match.winnerEntryId) : undefined;
  const winnerName = winnerEntry ? (winnerEntry.team?.name ?? t("unavailableTeam")) : null;
  const winnerFirst =
    match.winnerEntryId === match.homeEntryId ? `${home}-${away}` : `${away}-${home}`;
  return {
    score: t("pensShort", { score: `${home}–${away}` }),
    statement: winnerName
      ? t("pensWon", { team: winnerName, score: winnerFirst })
      : t("pensScore", { score: `${home}-${away}` }),
  };
}

/** The match feeding a side of this match, or null for a first-round match. */
export function feederOf(
  match: TournamentMatch,
  side: Side,
): { round: number; position: number } | null {
  return knockoutFeeder(match.round, match.position, side);
}

/** The team name shown for a side, or the placeholder that says where it will come from. */
export function sideText(
  t: TeamsText,
  match: TournamentMatch,
  side: Side,
  entries: Entries,
  totalRounds: number,
): { name: string | null; placeholder: string } {
  const entryId = side === "home" ? match.homeEntryId : match.awayEntryId;
  const entry = entryId ? entries.get(entryId) : undefined;
  if (entry) {
    return { name: entry.team?.name ?? t("unavailableTeam"), placeholder: "" };
  }
  const feeder = feederOf(match, side);
  if (feeder) {
    return {
      name: null,
      placeholder: t("winnerOf", {
        match: `${roundLabel(t, feeder.round, totalRounds)} ${feeder.position}`,
      }),
    };
  }
  return { name: null, placeholder: t("matchBye") };
}

export interface BracketCard {
  readonly match: TournamentMatch;
  readonly x: number;
  readonly y: number;
}

export interface BracketLink {
  readonly key: string;
  readonly path: string;
  /** Mint when the feeding match has a recorded winner; subdued while it is unresolved. */
  readonly confirmed: boolean;
}

export interface BracketLayout {
  readonly width: number;
  readonly height: number;
  readonly cards: readonly BracketCard[];
  readonly links: readonly BracketLink[];
}

/** Columns for rounds, rows for slots; each later match sits midway between the two it is fed by. */
export function bracketLayout(matches: readonly TournamentMatch[]): BracketLayout {
  const totalRounds = totalRoundsOf(matches);
  const byKey = new Map(matches.map((match) => [`${match.round}:${match.position}`, match]));
  const tops = new Map<string, number>();
  const topOf = (match: TournamentMatch): number => {
    const key = `${match.round}:${match.position}`;
    const known = tops.get(key);
    if (known !== undefined) return known;
    let top: number;
    if (match.round === 1) {
      top = (match.position - 1) * SLOT_HEIGHT;
    } else {
      const getFeeder = (side: Side) => {
        const feeder = feederOf(match, side);
        return feeder ? byKey.get(`${feeder.round}:${feeder.position}`) : undefined;
      };
      const home = getFeeder("home");
      const away = getFeeder("away");
      const feedTops = [home, away]
        .filter((feeder): feeder is TournamentMatch => feeder !== undefined)
        .map(topOf);
      top =
        feedTops.length === 0
          ? 0
          : feedTops.reduce((sum, value) => sum + value, 0) / feedTops.length;
    }
    tops.set(key, top);
    return top;
  };
  const columnX = (round: number) => (round - 1) * (CARD_WIDTH + COLUMN_GAP);
  const cards = matches.map((match) => ({ match, x: columnX(match.round), y: topOf(match) }));
  const links: BracketLink[] = [];
  for (const source of matches) {
    const slot = knockoutAdvancement(source.round, source.position, totalRounds);
    const target = slot ? byKey.get(`${slot.round}:${slot.position}`) : undefined;
    if (!slot || !target) continue;
    const startX = columnX(source.round) + CARD_WIDTH;
    const startY = topOf(source) + CARD_HEIGHT / 2;
    const elbowX = startX + COLUMN_GAP / 2;
    links.push({
      key: `${source.round}:${source.position}->${target.round}:${target.position}`,
      path: `M${startX} ${startY}H${elbowX}V${topOf(target) + CARD_HEIGHT / 2}H${columnX(target.round)}`,
      confirmed:
        source.winnerEntryId !== null &&
        source.winnerEntryId === (slot.side === "home" ? target.homeEntryId : target.awayEntryId),
    });
  }
  const height = cards.reduce((most, card) => Math.max(most, card.y + CARD_HEIGHT), 0);
  const width = totalRounds * CARD_WIDTH + Math.max(0, totalRounds - 1) * COLUMN_GAP;
  return { width, height, cards, links };
}

/** `min` is the smallest overview; readable detail comes from zooming in, not from shrinking the type. */
export const BRACKET_SCALE = { min: 0.12, max: 1.6, step: 0.15 } as const;

/** The scale at which the whole diagram fits the viewport, never above natural size. */
export function fitScale(
  layoutWidth: number,
  viewportWidth: number,
  layoutHeight = 0,
  viewportHeight = Number.POSITIVE_INFINITY,
): number {
  if (layoutWidth <= 0 || viewportWidth <= 0) return 1;
  const byWidth = viewportWidth / layoutWidth;
  const byHeight = layoutHeight > 0 ? viewportHeight / layoutHeight : 1;
  return Math.min(1, Math.max(BRACKET_SCALE.min, Math.min(byWidth, byHeight)));
}

export function clampScale(scale: number): number {
  return Math.min(BRACKET_SCALE.max, Math.max(BRACKET_SCALE.min, scale));
}
