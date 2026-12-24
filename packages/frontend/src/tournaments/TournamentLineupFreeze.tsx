import { useEffect, useId, useRef, useState } from "react";
import { AccountMenuChevronIcon, useHoomaTranslation } from "@hooma/ui";
import type { TournamentFrozenLineup } from "@hooma/contracts/tournaments";
import { HoomaApiError } from "../http";

/** The two lineup commands this form uses. Both are real server calls; the form simulates nothing. */
export interface LineupFreezeApi {
  readFrozenLineup(
    tournamentId: string,
    matchId: string,
    entryId: string,
    signal?: AbortSignal,
  ): Promise<TournamentFrozenLineup>;
  freezeLineup(
    tournamentId: string,
    matchId: string,
    entryId: string,
    input: { starterUserIds: string[]; benchUserIds: string[] },
  ): Promise<void>;
  teamRoster(
    teamId: string,
    signal?: AbortSignal,
  ): Promise<{
    players: { userId: string; user: { presentation: { displayName: string } | null } }[];
  }>;
}

type Slot = "STARTER" | "BENCH";
type Player = { userId: string; name: string | null; unavailable?: true };

function sameLineup(
  saved: NonNullable<TournamentFrozenLineup>,
  draft: NonNullable<TournamentFrozenLineup>,
) {
  const sameSide = (left: string[], right: string[]) =>
    left.length === right.length && left.every((id) => right.includes(id));
  return (
    sameSide(saved.starterUserIds, draft.starterUserIds) &&
    sameSide(saved.benchUserIds, draft.benchUserIds)
  );
}

function selectedNames(
  details: unknown,
  key: "conflictingPlayerIds" | "ineligiblePlayerIds",
  roster: readonly Player[],
  selection: Record<string, Slot>,
) {
  if (!details || typeof details !== "object") return "";
  const ids = (details as Record<string, unknown>)[key];
  if (!Array.isArray(ids)) return "";
  return roster
    .filter(({ userId }) => Object.hasOwn(selection, userId) && ids.includes(userId))
    .flatMap(({ name }) => (name ? [name] : []))
    .join(", ");
}

function lineupMessage(
  error: unknown,
  isArabic: boolean,
  roster: readonly Player[] = [],
  selection: Record<string, Slot> = {},
  reading = false,
): string {
  if (error instanceof HoomaApiError) {
    switch (error.code) {
      case "TOURNAMENT_LINEUP_OPPOSING_SIDE": {
        const names = selectedNames(error.details, "conflictingPlayerIds", roster, selection);
        return isArabic
          ? `اللاعب ما ينجمش يلعب مع الزوز فرق في نفس المقابلة. نحّي ${names || "اللاعب الموجود في تشكيلة الفريق الآخر"} من الأساسيين ولا الاحتياط وعاود احفظ.`
          : `A player can only appear on one side in this match. Remove ${names || "the player already in the opposing lineup"} from your starters or bench, then save again.`;
      }
      case "TOURNAMENT_LINEUP_INVALID": {
        const names = selectedNames(error.details, "ineligiblePlayerIds", roster, selection);
        return isArabic
          ? `التشكيلة للاعبين النشطين في فريقك فقط. نحّي ${names || "أي لاعب ما عادش نشط في فريقك"} واختار لاعب نشط بلاصتو.`
          : `Only active Team members can play. Remove ${names || "any player who is no longer an active member of your Team"} and choose an active replacement.`;
      }
      case "TOURNAMENT_LINEUP_FROZEN":
        return isArabic
          ? "تشكيلة الفريق تتحفظ مرة واحدة لكل مقابلة. افتح التشكيلة المحفوظة باش تتثبت منها."
          : "Your side’s lineup can only be saved once per match. Open the saved lineup to review it.";
      case "TOURNAMENT_LINEUP_LOCKED":
        return isArabic
          ? "التشكيلة تتحفظ قبل ضربة البداية فقط. المقابلة وفات، ارجع لصفحة المقابلة."
          : "Lineups can only be saved before kickoff. This match is completed. Return to the fixture to view its result.";
      case "TOURNAMENT_NOT_IN_PROGRESS":
        return isArabic
          ? "تنجم تحفظ التشكيلة كان وقت اللي الدورة جارية. ارجع للدورة وتثبّت من حالتها."
          : "Lineups can only be saved while the tournament is in progress. Return to the tournament and check its status.";
      case "TOURNAMENT_ENTRY_NOT_FOUND":
      case "TOURNAMENT_MATCH_NOT_FOUND":
      case "TOURNAMENT_NOT_FOUND":
        return isArabic
          ? "التشكيلة لازم تكون لفريق في مقابلة موجودة. ارجع للدورة وافتح المقابلة الحالية لفريقك."
          : "You can only use a lineup for a Team in its current fixture. Return to Tournaments and reopen your Team’s fixture.";
      case "TOURNAMENT_TEAM_MANAGER_REQUIRED":
      case "TOURNAMENT_FORBIDDEN":
        return isArabic
          ? "كان مسؤول الفريق ينجم يتصرّف في التشكيلة. اطلب من مسؤول فريقك يفتح المقابلة."
          : "Only a manager of this Team can manage its lineup. Ask your Team’s manager to open this fixture.";
      case "VALIDATION_ERROR":
      case "REQUEST_BODY_INVALID":
      case "PAYLOAD_TOO_LARGE":
        return isArabic
          ? "اختار لاعب أساسي على الأقل: 40 لاعب كحد أقصى في كل قائمة، وكل لاعب يظهر مرة واحدة. أصلح اختياراتك وعاود احفظ."
          : "Choose at least one starter and no more than 40 starters or 40 on the bench. Each player can appear once. Correct the lineup and save again.";
    }
    if (error.status === 401) {
      return isArabic
        ? "لازم تدخل بحسابك باش تتصرّف في التشكيلة. ادخل من جديد وافتح المقابلة."
        : "You must be signed in to manage a lineup. Sign in again and reopen this fixture.";
    }
  }
  return reading
    ? isArabic
      ? "ما نجّمش نحمّل التشكيلة. عاود جرّب."
      : "The lineup could not be loaded. Try again."
    : isArabic
      ? "ما نجّمش نتأكّد من الحفظ. اختياراتك ما تبدّلتش. عاود جرّب."
      : "The save could not be confirmed. Your selections are unchanged. Try again.";
}

function lineupSlots(saved: NonNullable<TournamentFrozenLineup>): Record<string, Slot> {
  return Object.fromEntries([
    ...saved.starterUserIds.map((id) => [id, "STARTER" as const]),
    ...saved.benchUserIds.map((id) => [id, "BENCH" as const]),
  ]);
}

function includeUnavailable(roster: Player[], selection: Record<string, Slot>): Player[] {
  const known = new Set(roster.map(({ userId }) => userId));
  return [
    ...roster,
    ...Object.keys(selection)
      .filter((userId) => !known.has(userId))
      .map((userId) => ({ userId, name: null, unavailable: true as const })),
  ];
}

/**
 * A Team manager's lineup for one fixture side, frozen once before kickoff. Choices come from the Team's own roster.
 * Minimum and maximum sizes are the current contract (at least one starter, at most 40 per side). Minimum lineup policy
 * is still an open owner decision (V6 p.26), so it is not enforced here beyond the contract.
 */
export function TournamentLineupFreeze({
  api,
  tournamentId,
  matchId,
  entryId,
  teamId,
  teamName,
}: {
  api: LineupFreezeApi;
  tournamentId: string;
  matchId: string;
  entryId: string;
  teamId: string;
  teamName: string;
}) {
  const isArabic = useHoomaTranslation().language === "ar";
  const unavailable = isArabic ? "لاعب غير متاح" : "Unavailable player";
  const unknownPlayer = isArabic ? "لاعب HOOMA" : "HOOMA user";
  const scope = useRef<AbortController | null>(null);
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [loadError, setLoadError] = useState<{ cause: unknown } | null>(null);
  const [slots, setSlots] = useState<Record<string, Slot>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [frozen, setFrozen] = useState(false);
  const [alreadyFrozen, setAlreadyFrozen] = useState<{ saved: TournamentFrozenLineup } | null>(
    null,
  );
  const [readAttempt, setReadAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const bodyId = useId();

  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    setPlayers(null);
    setLoadError(null);
    setSlots({});
    setFrozen(false);
    setAlreadyFrozen(null);
    setBusy(false);
    setError("");
    Promise.all([
      api.teamRoster(teamId, controller.signal),
      api.readFrozenLineup(tournamentId, matchId, entryId, controller.signal),
    ])
      .then(([response, saved]) => {
        if (controller.signal.aborted) return;
        const roster = response.players.map((player) => ({
          userId: player.userId,
          name: player.user.presentation?.displayName ?? null,
        }));
        const selection = saved ? lineupSlots(saved) : {};
        setSlots(selection);
        setFrozen(saved !== null);
        // A frozen player may no longer be on the Team roster.
        setPlayers(includeUnavailable(roster, selection));
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setLoadError({ cause: caught });
      });
    return () => controller.abort();
  }, [api, teamId, tournamentId, matchId, entryId, readAttempt]);

  const starters = Object.keys(slots).filter((id) => slots[id] === "STARTER");
  const bench = Object.keys(slots).filter((id) => slots[id] === "BENCH");

  const choose = (userId: string, slot: Slot) =>
    setSlots((current) => {
      const next = { ...current };
      if (next[userId] === slot) delete next[userId];
      else next[userId] = slot;
      return next;
    });

  const readSaved = (signal: AbortSignal) =>
    api.readFrozenLineup(tournamentId, matchId, entryId, signal);

  const submit = async () => {
    const signal = scope.current?.signal;
    if (!signal || signal.aborted) return;
    setBusy(true);
    setError("");
    const draft = { starterUserIds: starters, benchUserIds: bench };
    try {
      await api.freezeLineup(tournamentId, matchId, entryId, draft);
      if (!signal.aborted) setFrozen(true);
    } catch (caught) {
      if (signal.aborted) return;
      const frozenRefusal =
        caught instanceof HoomaApiError && caught.code === "TOURNAMENT_LINEUP_FROZEN";
      const mayHaveSaved = !(caught instanceof HoomaApiError) || caught.status >= 500;
      // A lost response can hide a successful freeze. Only an identical canonical readback confirms this draft.
      const saved =
        frozenRefusal || mayHaveSaved ? await readSaved(signal).catch(() => null) : null;
      if (signal.aborted) return;
      if (saved && sameLineup(saved, draft)) {
        setFrozen(true);
      } else {
        const existing = frozenRefusal || saved !== null;
        setAlreadyFrozen(existing ? { saved } : null);
        setError(
          lineupMessage(
            existing ? new HoomaApiError("", 409, "TOURNAMENT_LINEUP_FROZEN") : caught,
            isArabic,
            players ?? [],
            slots,
          ),
        );
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  };

  const viewSaved = async () => {
    const signal = scope.current?.signal;
    if (!signal || signal.aborted || !alreadyFrozen) return;
    setBusy(true);
    try {
      const saved = alreadyFrozen.saved ?? (await readSaved(signal));
      if (signal.aborted) return;
      if (!saved) {
        setError(lineupMessage(undefined, isArabic, [], {}, true));
        return;
      }
      const selection = lineupSlots(saved);
      setSlots(selection);
      setPlayers((current) => includeUnavailable(current ?? [], selection));
      setFrozen(true);
      setAlreadyFrozen(null);
      setError("");
    } catch (caught) {
      if (!signal.aborted) setError(lineupMessage(caught, isArabic, [], {}, true));
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  };

  const summary = loadError
    ? isArabic
      ? "ما نجّمش نحمّل التشكيلة"
      : "Could not be loaded"
    : players === null
      ? isArabic
        ? "نحمّل في اللاعبين…"
        : "Loading the roster…"
      : isArabic
        ? `${frozen ? "التشكيلة محفوظة · " : ""}${starters.length} أساسي · ${bench.length} احتياط`
        : `${frozen ? "Saved lineup · " : ""}${starters.length} starter${starters.length === 1 ? "" : "s"} · ${bench.length} on the bench`;

  return (
    <section
      className="lineup-freeze"
      aria-label={isArabic ? `تشكيلة ${teamName}` : `Lineup for ${teamName}`}
      dir={isArabic ? "rtl" : "ltr"}
    >
      <h4 className="lineup-freeze__title">
        <button
          type="button"
          className="lineup-freeze__toggle"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((now) => !now)}
        >
          <span>
            {isArabic ? "التشكيلة" : "Lineup"} · {teamName}
            <small className="lineup-freeze__status">{summary}</small>
          </span>
          <span className="lineup-freeze__chevron">
            <AccountMenuChevronIcon />
          </span>
        </button>
      </h4>
      {/* Hidden, not removed: closing the panel never loses an unsaved selection. */}
      <div id={bodyId} className="lineup-freeze__body" hidden={!open}>
        {loadError ? (
          <>
            <p role="alert" className="lineup-freeze__error">
              {lineupMessage(loadError.cause, isArabic, [], {}, true)}
            </p>
            <button
              type="button"
              className="lineup-freeze__save"
              onClick={() => setReadAttempt((attempt) => attempt + 1)}
            >
              {isArabic ? "عاود حمّل التشكيلة" : "Retry lineup"}
            </button>
          </>
        ) : players === null ? null : players.length === 0 ? (
          <p className="lineup-freeze__status">
            {isArabic
              ? "ما فماش لاعبين نشطين في الفريق."
              : "This Team has no active players to choose from."}
          </p>
        ) : (
          <ul className="lineup-freeze__list">
            {players
              .filter((player) => !frozen || slots[player.userId])
              .map((player) => {
                const slot = slots[player.userId];
                return (
                  <li key={player.userId} className="lineup-freeze__row">
                    <span className="lineup-freeze__name">
                      {player.name ?? (player.unavailable ? unavailable : unknownPlayer)}
                    </span>
                    <button
                      type="button"
                      disabled={frozen || busy}
                      aria-pressed={slot === "STARTER"}
                      onClick={() => choose(player.userId, "STARTER")}
                      className="lineup-freeze__pick"
                    >
                      {isArabic ? "أساسي" : "Starter"}
                    </button>
                    <button
                      type="button"
                      disabled={frozen || busy}
                      aria-pressed={slot === "BENCH"}
                      onClick={() => choose(player.userId, "BENCH")}
                      className="lineup-freeze__pick"
                    >
                      {isArabic ? "احتياط" : "Bench"}
                    </button>
                  </li>
                );
              })}
          </ul>
        )}
        {error ? (
          <p role="alert" className="lineup-freeze__error">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          className="lineup-freeze__save"
          disabled={
            frozen ||
            busy ||
            (!alreadyFrozen &&
              (players === null ||
                Boolean(loadError) ||
                starters.length === 0 ||
                starters.length > 40 ||
                bench.length > 40))
          }
          onClick={alreadyFrozen ? viewSaved : submit}
        >
          {alreadyFrozen
            ? isArabic
              ? "شوف التشكيلة المحفوظة"
              : "View saved lineup"
            : isArabic
              ? frozen
                ? "التشكيلة محفوظة"
                : busy
                  ? "نحفظ…"
                  : "احفظ التشكيلة"
              : frozen
                ? "Lineup saved"
                : busy
                  ? "Saving…"
                  : "Save lineup"}
        </button>
      </div>
    </section>
  );
}
