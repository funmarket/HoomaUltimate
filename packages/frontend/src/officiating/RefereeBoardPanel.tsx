import {
  durationLabel,
  liveRefereeArabic,
  liveRefereeEnglish,
  loggedStoppageSeconds,
  refereeClockLabel,
} from "./referee-period-timing";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { RefereePreparation } from "./RefereePreparation";
import { PrivateFixtureRoster } from "./PrivateFixtureRoster";
import { useCallback, useEffect, useId, useMemo, useState, useRef, type ReactNode } from "react";
import { refereeWinnerReasonSchema } from "@hooma/contracts/officiating";
import type { RefereeDirectoryPage } from "@hooma/contracts/profile";
import type {
  MatchRefereeCandidate,
  RefereeWinnerReason,
  OfficiatingEvent,
  OfficiatingPhase,
  OfficiatingState,
  OfficiatingStoppageReason,
  OfficiatingSideLineup,
} from "@hooma/contracts/officiating";
import { MatchRefereeCandidates } from "./MatchRefereeCandidates";
import { PenaltyShootoutControls } from "./PenaltyShootoutControls";
import {
  RefereeBoardCard,
  RefereeBoardScoreboard,
  type RefereeBoardCardEvent,
} from "./RefereeBoardCard";
import { RefereeUserSearch, type SearchRefereeUsers } from "./RefereeUserSearch";
import { RefereeConsole } from "./RefereeConsole";
import type { RefereeEventKind } from "../referee/RefereeEventIcons";
import type { RefereeBoardApi } from "./api";
import { useIdentityScope } from "../identity-scope";
import { useRefereeBoard, type BoardCommandOutcome } from "./use-referee-board";
import "./referee-board-panel.css";

export interface FixturePresentation {
  readonly score: OfficiatingState["score"];
  readonly phaseLabel: string;
  readonly clockLabel: string;
  readonly minimumLabel: string | undefined;
  readonly started: boolean;
  readonly revision: number;
  readonly focused: boolean;
  readonly live: boolean;
  readonly paused: boolean;
  readonly viewerRole?: OfficiatingState["viewer"]["role"];
}

export interface RefereeBoardPanelProps {
  readonly api: RefereeBoardApi;
  readonly tournamentId: string;
  readonly matchId: string;
  readonly onSetupChanged?: () => void;
  readonly searchAppointmentUsers?: SearchRefereeUsers;
  readonly initialDirectoryUsername?: string | undefined;
  readonly onPrivateChange?: () => void;
  /** Inline Tournament fixture uses the same server read and clock as this Board. */
  readonly renderFixture?: (board: ReactNode, presentation?: FixturePresentation) => ReactNode;
  readonly viewerEventsInFixture?: boolean;
  readonly consoleScoreboardSupplement?: ReactNode;
}

const PERIOD_LABEL: Record<OfficiatingPhase, string> = {
  READY: "Before kickoff",
  FIRST_HALF: "First half",
  HALF_TIME: "Half time",
  SECOND_HALF: "Second half",
  ET_FIRST_HALF: "Extra time · first half",
  ET_HALF_TIME: "Extra time · half time",
  ET_SECOND_HALF: "Extra time · second half",
  FULL_TIME: "Full time",
};

const PERIOD_LABEL_AR: Record<OfficiatingPhase, string> = {
  READY: "قبل ضربة البداية",
  FIRST_HALF: "الشوط الأول",
  HALF_TIME: "بين الشوطين",
  SECOND_HALF: "الشوط الثاني",
  ET_FIRST_HALF: "الحصّة الإضافية الأولى",
  ET_HALF_TIME: "راحة الوقت الإضافي",
  ET_SECOND_HALF: "الحصّة الإضافية الثانية",
  FULL_TIME: "نهاية المباراة",
};

const WINNER_REASONS: Record<RefereeWinnerReason, string> = {
  FORFEIT_WALKOVER: "Forfeit or walkover",
  INSUFFICIENT_PLAYERS: "Insufficient players",
  DISCIPLINARY_ABANDONMENT: "Disciplinary abandonment",
  OFFICIAL_COIN_TOSS: "Referee coin toss",
};

type CardKind = "WARNING" | "YELLOW" | "RED";

/** The Board for one Tournament fixture. Every control sends a real command; a control shows only when it is allowed. */
export function RefereeBoardPanel({
  api,
  tournamentId,
  matchId,
  onSetupChanged,
  searchAppointmentUsers,
  initialDirectoryUsername,
  onPrivateChange,
  renderFixture,
  viewerEventsInFixture,
  consoleScoreboardSupplement,
}: RefereeBoardPanelProps) {
  const account = useIdentityScope();
  const { language } = useHoomaTranslation();
  const isArabic = language === "ar";
  const copy = isArabic ? liveRefereeArabic : liveRefereeEnglish;
  const contextKey = `${account ?? "none"}|${tournamentId}|${matchId}`;
  const {
    state,
    error,
    syncError,
    syncBlocked,
    syncStale,
    online,
    syncing,
    busy,
    queuedCount,
    act,
    reload,
    closeRecording,
  } = useRefereeBoard(api, tournamentId, matchId);
  const appointmentId = useId();
  const appointmentTrigger = useRef<HTMLButtonElement>(null);
  const [appointmentOpenFor, setAppointmentOpenFor] = useState<string>();
  const [appointmentOpenedInitially, setAppointmentOpenedInitially] = useState<string>();
  const [sheet, setSheet] = useState<RefereeEventKind | null>(null);
  const eventTrigger = useRef<HTMLButtonElement | null>(null);
  const popup = useRef<HTMLDivElement>(null);
  const restoreEventFocus = useRef(false);
  const [incidentPlayer, setIncidentPlayer] = useState("");
  const [incoming, setIncoming] = useState("");
  const [linkedFoul, setLinkedFoul] = useState("");
  const [eventAwaiting, setEventAwaiting] = useState(false);
  const [sheetSide, setSheetSide] = useState<"HOME" | "AWAY">("HOME");
  const [scorer, setScorer] = useState("");
  const [assister, setAssister] = useState("");
  const [ownGoal, setOwnGoal] = useState(false);
  const [correctsEventId, setCorrectsEventId] = useState("");
  const [outgoing, setOutgoing] = useState<string | null>(null);
  const [cardKind, setCardKind] = useState<CardKind>("YELLOW");
  const [addedPhase, setAddedPhase] = useState<OfficiatingPhase | null>(null);
  const [addedMinutes, setAddedMinutes] = useState(1);
  const [stoppageReason, setStoppageReason] = useState<OfficiatingStoppageReason | "">("");
  const [homePenalties, setHomePenalties] = useState("");
  const [awayPenalties, setAwayPenalties] = useState("");
  const [winnerSide, setWinnerSide] = useState<"HOME" | "AWAY" | "">("");
  const [winnerReason, setWinnerReason] = useState<RefereeWinnerReason | "">("");
  const [winnerNote, setWinnerNote] = useState("");
  const [winnerOpen, setWinnerOpen] = useState(false);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [consoleContext, setConsoleContext] = useState<string>();
  const openConsole = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const exitConsole = useCallback(() => {
    returnFocus.current = true;
    setConsoleContext(undefined);
  }, []);
  // The command key of the last command this viewer sent; the receipt is read back from the server timeline by key.
  const [receiptKey, setReceiptKey] = useState<string | null>(null);
  // The pending event whose command key is reused until the server confirms or refuses it. It belongs to one context.
  const pendingEvent = useRef<{
    context: string;
    key: string;
    signature: string;
  } | null>(null);

  const closeEventSheet = useCallback(() => {
    restoreEventFocus.current = true;
    setSheet(null);
    setOutgoing(null);
    setIncoming("");
    setIncidentPlayer("");
    setLinkedFoul("");
    setEventAwaiting(false);
    setScorer("");
    setAssister("");
    setOwnGoal(false);
    setCorrectsEventId("");
    setCardKind("YELLOW");
  }, []);

  useEffect(() => {
    if (sheet && !busy && !popup.current?.contains(document.activeElement)) {
      const focus =
        popup.current?.querySelector<HTMLButtonElement>("button:enabled") ?? popup.current;
      focus?.focus({ preventScroll: true });
    } else if (!sheet && !busy && restoreEventFocus.current) {
      restoreEventFocus.current = false;
      eventTrigger.current?.focus({ preventScroll: true });
      eventTrigger.current = null;
    }
  }, [sheet, busy]);

  useEffect(() => {
    if (!eventAwaiting || !receiptKey) return;
    if (state?.timeline.some((event) => event.commandKey === receiptKey)) {
      pendingEvent.current = null;
      closeEventSheet();
    }
  }, [eventAwaiting, receiptKey, state, closeEventSheet]);

  // A different fixture or viewer discards every selection, sheet and pending command key from the previous context.
  useEffect(() => {
    pendingEvent.current = null;
    eventTrigger.current = null;
    restoreEventFocus.current = false;
    setEventAwaiting(false);
    setIncidentPlayer("");
    setIncoming("");
    setLinkedFoul("");
    setConsoleContext(undefined);
    setSheet(null);
    setSheetSide("HOME");
    setScorer("");
    setAssister("");
    setOwnGoal(false);
    setCorrectsEventId("");
    setOutgoing(null);
    setCardKind("YELLOW");
    setAddedPhase(null);
    setStoppageReason("");
    setPeriodOpen(false);
    setWinnerOpen(false);
    setWinnerSide("");
    setWinnerReason("");
    setWinnerNote("");
    setHomePenalties("");
    setAwayPenalties("");
    setReceiptKey(null);
  }, [contextKey]);

  useEffect(() => {
    if (!returnFocus.current || consoleContext !== undefined) return;
    returnFocus.current = false;
    openConsole.current?.focus();
  }, [consoleContext]);

  // The clock is the server's reading plus the time since that reading was received: no API call per second.
  const receivedAt = useMemo(() => Date.now(), [state]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const liveExtra = Math.max(0, Math.floor((nowMs - receivedAt) / 1000));
  // Display only: every clock derives from a server sample; ticking cannot submit a transition.
  const running =
    (state?.clockRunning ?? false) ||
    (state?.stoppage ?? null) !== null ||
    (state?.intervalRemainingSeconds ?? 0) > liveExtra;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);
  const model = useMemo(
    () => (state ? toCardModel(state, liveExtra, isArabic) : null),
    [state, liveExtra, isArabic],
  );

  // Signed out: no account-private Board state is requested or shown.
  if (account === null) return renderFixture?.(null) ?? null;
  if (!state || !model) {
    const loading = (
      <section className="referee-board-panel" aria-live="polite">
        <p className="referee-board-panel__status">
          {!online
            ? queuedCount > 0
              ? "Offline. Pending commands are still saved on this device."
              : "Offline. Reconnect to load the Referee Board."
            : error || "Loading the Referee Board…"}
        </p>
        {error && online ? (
          <button
            type="button"
            className="referee-board-panel__action"
            onClick={() => void reload()}
          >
            Reload
          </button>
        ) : null}
      </section>
    );
    return renderFixture ? renderFixture(loading) : loading;
  }

  const canControl = state.viewer.canControl && !state.fixture.completed;
  const assignment = state.assignment;
  const phase = state.phase;
  const addedOpen = addedPhase === phase;
  const paused = Boolean(state.pausedAt);
  const intervalRemaining = Math.max(0, (state.intervalRemainingSeconds ?? 0) - liveExtra);
  const confirmedMinimum = state.announcedAddedMinutes;
  const proposedMinimum = Math.max(confirmedMinimum, addedMinutes);
  const timedOut = Boolean(state.timedOutAt);
  const playingPeriod =
    phase === "FIRST_HALF" ||
    phase === "SECOND_HALF" ||
    phase === "ET_FIRST_HALF" ||
    phase === "ET_SECOND_HALF";
  const consoleAvailable =
    canControl &&
    (playingPeriod || phase === "HALF_TIME" || phase === "ET_HALF_TIME") &&
    typeof HTMLDialogElement !== "undefined" &&
    typeof HTMLDialogElement.prototype.showModal === "function";
  const inConsole = consoleAvailable && consoleContext === contextKey;
  const voidableGoal = state.timeline.find((event) => event.id === state.viewer.canVoidGoldenGoal);
  const live = playingPeriod && !paused && !timedOut && !state.fixture.completed;
  const needsShootout = state.competition === "KNOCKOUT" && state.score.home === state.score.away;
  const validShootout =
    [homePenalties, awayPenalties].every((value) => /^\d{1,2}$/.test(value)) &&
    Number(homePenalties) !== Number(awayPenalties);
  const canRecord = canControl && live;
  const canCorrectReview = Boolean(state.viewer.canCorrectReview);
  const canSeal =
    online &&
    !syncing &&
    Boolean(state.viewer.canSealReport) &&
    !state.deviceEvidencePending &&
    !syncBlocked &&
    queuedCount === 0;
  const canRecordShootout = Boolean(state.viewer.canRecordExtraTimeShootout);
  const awaitingKnockoutDecision = Boolean(
    state.knockoutDecisionDeadlineAt && (!state.report || state.report.status === "RETURNED"),
  );
  const missingShootout = needsShootout && !state.report?.shootout && !state.report?.advancement;
  const stoppageRunning = state.stoppage !== null;
  const isOrganizer = state.viewer.canManage;
  const isPending = state.viewer.role === "PENDING_OFFICIAL";

  // Every command is based on the revision of the state it is applied to, not on the render that created it.
  const run = (
    command: (revision: number) => Promise<OfficiatingState>,
    done?: () => void,
  ): Promise<BoardCommandOutcome> =>
    act(async (current) => {
      const next = await command(current.revision);
      done?.();
      if (next.privateFixtureId) onPrivateChange?.();
      return next;
    });

  const appointmentScope = `${contextKey}:${initialDirectoryUsername ?? ""}`;
  const appointmentOpen =
    appointmentOpenFor === appointmentScope ||
    (Boolean(initialDirectoryUsername) && appointmentOpenedInitially !== appointmentScope);
  const setAppointmentOpen = (open: boolean) => {
    setAppointmentOpenedInitially(appointmentScope);
    setAppointmentOpenFor(open ? appointmentScope : undefined);
  };
  const closeAppointment = () => {
    setAppointmentOpen(false);
    appointmentTrigger.current?.focus();
  };
  const appointmentTitle = assignment
    ? isArabic
      ? "بدّل الحكم"
      : "Change referee"
    : isArabic
      ? "عيّن حكم"
      : "Assign referee";
  const canEditAppointment = phase === "READY" && (state.enabled || state.viewer.canActivate);
  const privateTeamsOnly = isPrivateTeamOnly(state);

  // Event picking uses the frozen lineup only; a player who is not frozen for a side is never offered.
  const sideLineup: OfficiatingSideLineup = state.lineup[sheetSide === "HOME" ? "home" : "away"];
  const onField = sideLineup.players.filter((player) => player.onField);
  const bench = sideLineup.players.filter((player) => !player.onField && !player.dismissed);
  const teamOnlyIncidents = sideLineup.players.length === 0;
  const incidentPlayers = sideLineup.players.filter((player) => !player.dismissed);
  const focusEventSheet = (kind: RefereeEventKind, target: HTMLButtonElement) => {
    eventTrigger.current = target;
    setSheet(kind);
  };

  // A yellow or red card links to one foul on the same side that has no card yet, against the foul's player.
  const carded = new Set(
    state.timeline.filter((e) => e.kind === "CARD" && e.foulEventId).map((e) => e.foulEventId),
  );
  const linkableFouls = state.timeline.filter(
    (e) =>
      e.kind === "FOUL" &&
      e.side === sheetSide &&
      e.playerUserId === (teamOnlyIncidents ? null : incidentPlayer || undefined) &&
      !carded.has(e.id),
  );
  // The receipt is the stored event the server returned for this viewer's last command, found by its command key.
  const receipt = receiptKey
    ? (state.timeline.find((e) => e.commandKey === receiptKey) ?? null)
    : null;

  const recordWithKey = (
    input: {
      kind: RefereeEventKind;
      playerUserId: string | null;
      incomingUserId?: string | null;
      foulEventId?: string | null;
      assistUserId?: string | null;
      ownGoal?: boolean;
      correctsEventId?: string;
      voidGoal?: true;
    },
    side = sheetSide,
  ) => {
    // A retry of the same event (same content) reuses its command key, so an ambiguous network failure cannot record
    // it twice. The key is released only when the server confirms the event, so the next identical action is new.
    const signature = JSON.stringify([
      input.kind,
      side,
      cardKind,
      input.playerUserId,
      input.incomingUserId ?? null,
      input.foulEventId ?? null,
      input.assistUserId ?? null,
      input.ownGoal ?? false,
      input.correctsEventId ?? null,
      input.voidGoal ?? false,
    ]);
    const pending = pendingEvent.current;
    const reusable = pending && pending.context === contextKey && pending.signature === signature;
    const commandKey = reusable ? pending.key : `ref-${crypto.randomUUID()}`;
    pendingEvent.current = { context: contextKey, key: commandKey, signature };
    setReceiptKey(commandKey);
    return run((expectedRevision) =>
      api.recordEvent(tournamentId, matchId, {
        ...eventPayload(input, side, cardKind),
        commandKey,
        expectedRevision,
      } as OfficiatingEvent),
    ).then((outcome) => {
      if (pendingEvent.current?.key !== commandKey) return outcome;
      if (outcome === "applied" || outcome === "queued-offline") {
        pendingEvent.current = null;
        closeEventSheet();
      } else if (outcome === "refused") {
        pendingEvent.current = null;
        setReceiptKey(null);
      } else if (sheet && (outcome === "queued" || outcome === "ambiguous")) {
        // Keep the decision fixed while replay or confirmation is unresolved.
        setEventAwaiting(true);
      }
      return outcome;
    });
  };

  const minimumLabel =
    state.announcedAddedMinutes > 0 ? `${copy.minimum} +${state.announcedAddedMinutes}` : undefined;
  const presentation: FixturePresentation | undefined =
    (state.enabled || state.kickedOffAt) && !state.abandoned
      ? {
          score: state.score,
          phaseLabel: paused
            ? copy.paused
            : phase === "FULL_TIME" && !state.fixture.completed
              ? isArabic
                ? "نهاية المباراة · نتيجة مؤقتة"
                : "Full time · Provisional"
              : model.periodLabel,
          clockLabel: model.clockLabel,
          minimumLabel,
          started: Boolean(state.kickedOffAt),
          revision: state.revision,
          focused: inConsole,
          live,
          paused,
          viewerRole: state.viewer.role,
        }
      : undefined;

  // A refused local recording remains visible to its original account even if
  // the fixture has closed or the server no longer grants referee controls.
  const blockedNotice = syncBlocked ? (
    <p className="referee-board-panel__status" role="alert">
      {syncError}
    </p>
  ) : null;

  // Manually completed fixtures without an officiated report have no Board to display.
  if (state.fixture.completed && !state.kickedOffAt && !state.report) {
    return renderFixture ? renderFixture(blockedNotice) : blockedNotice;
  }

  // Ordinary viewers receive only the authorized timeline projection, never Board controls.
  if (
    !canControl &&
    !isOrganizer &&
    !isPending &&
    state.viewer.role !== "ORGANIZER" &&
    state.viewer.role !== "OFFICIAL" &&
    (!state.abandoned || Boolean(renderFixture))
  ) {
    if (!renderFixture)
      return (
        <>
          {blockedNotice}
          {presentation?.started ? (
            <section className="referee-board-card" dir="ltr" aria-label={copy.score}>
              <RefereeBoardScoreboard
                home={{
                  name: model.home.name,
                  badgeUrl: model.home.badgeUrl,
                  score: model.home.score,
                }}
                away={{
                  name: model.away.name,
                  badgeUrl: model.away.badgeUrl,
                  score: model.away.score,
                }}
                phaseLabel={presentation.phaseLabel}
                clockLabel={presentation.clockLabel}
                minimumLabel={minimumLabel}
                arabic={isArabic}
              />
            </section>
          ) : null}
        </>
      );
    return renderFixture(
      <>
        {blockedNotice}
        {presentation?.started && !viewerEventsInFixture ? (
          <section
            className="referee-board-card__timeline tournament-match-events"
            aria-label={copy.events}
            dir={isArabic ? "rtl" : "ltr"}
          >
            <h3>{copy.events}</h3>
            {model.timeline.length ? (
              <ol>
                {model.timeline.map((event) => (
                  <li key={event.id}>
                    <span className="referee-board-card__minute">{event.minute}</span>
                    <span className="referee-board-card__event-copy">
                      <strong>{event.label}</strong>
                      <span>{event.detail}</span>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p>{isArabic ? "ما تسجّلت حتى لقطة." : "No visible events recorded."}</p>
            )}
          </section>
        ) : null}
      </>,
      presentation,
    );
  }

  const boardContent = (
    <section className="referee-board-panel" aria-label="Referee Board">
      {state.privateFixtureId && !privateTeamsOnly && state.viewer.role === "OFFICIAL" ? (
        <PrivateFixtureRoster
          key={contextKey}
          state={state}
          busy={busy}
          onAdd={(input) =>
            run(async (expectedRevision) => {
              await api.addPrivateParticipant(matchId, { ...input, expectedRevision });
              return api.state(tournamentId, matchId);
            })
          }
          onRedact={(participantId) =>
            run(async () => {
              await api.anonymizeExternalParticipant(matchId, participantId);
              return api.state(tournamentId, matchId);
            })
          }
        />
      ) : null}
      {isOrganizer ? (
        <section
          className="referee-board-panel__appointment"
          aria-label={isArabic ? "تعيين الحكم" : "Appointment"}
          dir={isArabic ? "rtl" : "ltr"}
        >
          <div className="referee-board-panel__appointment-heading">
            <h2>
              {canEditAppointment ? (
                <button
                  ref={appointmentTrigger}
                  type="button"
                  className="referee-board-panel__appointment-title"
                  aria-expanded={state.enabled && appointmentOpen}
                  aria-controls={appointmentId}
                  aria-disabled={busy}
                  onClick={() => {
                    if (busy) return;
                    if (state.enabled) setAppointmentOpen(!appointmentOpen);
                    else
                      void run((revision) =>
                        api.setActivation(tournamentId, matchId, {
                          enabled: true,
                          expectedRevision: revision,
                        }),
                      ).then((outcome) => {
                        if (outcome === "applied") setAppointmentOpen(true);
                      });
                  }}
                >
                  {appointmentTitle} <span aria-hidden="true">⌄</span>
                </button>
              ) : isArabic ? (
                "تعيين الحكم"
              ) : (
                "Referee assignment"
              )}
            </h2>
            {canEditAppointment && state.enabled ? (
              <details className="referee-board-panel__appointment-overflow">
                <summary aria-label={isArabic ? "خيارات الحكم" : "Referee options"}>⋯</summary>
                <div className="referee-board-panel__appointment-options">
                  {assignment ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={(event) => {
                        const menu = event.currentTarget.closest("details");
                        void run((revision) =>
                          api.revoke(tournamentId, matchId, { expectedRevision: revision }),
                        ).then((outcome) => {
                          if (outcome === "applied" && menu) {
                            menu.open = false;
                            closeAppointment();
                          }
                        });
                      }}
                    >
                      {isArabic ? "نحّي الحكم" : "Remove referee"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run((revision) =>
                        api.setActivation(tournamentId, matchId, {
                          enabled: false,
                          expectedRevision: revision,
                        }),
                      ).then((outcome) => {
                        if (outcome === "applied") closeAppointment();
                      })
                    }
                  >
                    {isArabic ? "سكّر لوحة الحكم" : "Turn Referee Board off"}
                  </button>
                </div>
              </details>
            ) : null}
          </div>
          <p className="referee-board-panel__status">
            {assignment ? (
              <>
                {isArabic ? "الحكم:" : "Referee:"}{" "}
                <bdi>{assignment.officialName ?? (isArabic ? "حكم" : "Official")}</bdi>
                {" · "}
                {assignment.status === "ACTIVE"
                  ? isArabic
                    ? "وافق"
                    : "accepted"
                  : isArabic
                    ? "يستنّى في الموافقة"
                    : "awaiting acceptance"}
              </>
            ) : isArabic ? (
              "ما تعيّن حتى حكم."
            ) : (
              "No referee appointed for this fixture."
            )}
          </p>
          {phase === "READY" && !state.enabled && !state.viewer.canActivate ? (
            <p className="referee-board-panel__status">
              {isArabic
                ? "تعيين حكم موش متاح للماتش هذا."
                : "Referee assignment is not available for this fixture."}
            </p>
          ) : null}
          <div
            id={appointmentId}
            hidden={!canEditAppointment || !state.enabled || !appointmentOpen}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                closeAppointment();
              }
            }}
          >
            {canEditAppointment && state.enabled && appointmentOpen ? (
              <>
                {!assignment ? (
                  <button
                    type="button"
                    className="referee-board-panel__action"
                    disabled={busy}
                    onClick={() =>
                      void run((revision) =>
                        api.appoint(tournamentId, matchId, {
                          mode: "SELF",
                          expectedRevision: revision,
                        }),
                      ).then((outcome) => {
                        if (outcome === "applied") closeAppointment();
                      })
                    }
                  >
                    {isArabic ? "نحكّم الماتش بنفسي" : "Officiate this fixture myself"}
                  </button>
                ) : null}
                <RefereeAppointmentPicker
                  key={appointmentScope}
                  api={api}
                  search={searchAppointmentUsers}
                  initialUsername={initialDirectoryUsername}
                  candidates={state.appointmentCandidates}
                  busy={busy}
                  isArabic={isArabic}
                  onInvite={async (username) => {
                    const outcome = await run((revision) =>
                      api.appoint(tournamentId, matchId, {
                        mode: username === initialDirectoryUsername ? "DIRECTORY" : "USERNAME",
                        username,
                        expectedRevision: revision,
                      }),
                    );
                    if (outcome === "applied") closeAppointment();
                    return outcome;
                  }}
                />
              </>
            ) : null}
          </div>
        </section>
      ) : null}

      {isPending ? (
        <div className="referee-board-panel__accept" role="group" aria-label="Appointment">
          <p>You are appointed to officiate this fixture.</p>
          <button
            type="button"
            className="referee-board-panel__action"
            disabled={busy}
            onClick={() =>
              run((revision) =>
                api.respond(tournamentId, matchId, {
                  decision: "ACCEPT",
                  expectedRevision: revision,
                }),
              )
            }
          >
            Accept
          </button>
          <button
            type="button"
            className="referee-board-panel__action"
            disabled={busy}
            onClick={() =>
              run(
                (revision) =>
                  api.respond(tournamentId, matchId, {
                    decision: "DECLINE",
                    expectedRevision: revision,
                  }),
                onSetupChanged,
              )
            }
          >
            Decline
          </button>
        </div>
      ) : null}

      {receiptKey ? (
        <p className="referee-board-panel__status" role="status">
          {receipt
            ? `Recorded: ${receipt.kind.toLowerCase()}${receipt.playerName ? ` ${receipt.playerName}` : ""} at ${Math.floor(receipt.clockSeconds / 60)}′, revision ${receipt.revision}.`
            : queuedCount > 0
              ? syncBlocked
                ? "Saved on this device; synchronization is blocked."
                : "Saved on this device · waiting to sync"
              : busy
                ? "Recording…"
                : "Not confirmed by the server yet. Check sync before recording again."}
        </p>
      ) : null}
      {queuedCount > 0 || syncError || syncing || (!online && state.viewer.role === "OFFICIAL") ? (
        <div
          className="referee-board-panel__status"
          role={syncError && online ? "alert" : "status"}
        >
          <p>
            {syncStale
              ? "Stale recording. Your commands remain saved."
              : syncBlocked || (syncError && online && !syncing)
                ? "Synchronization failed. Unconfirmed changes remain saved."
                : !online
                  ? "Offline. Pending commands will sync when you reconnect."
                  : syncing
                    ? "Synchronizing recorded commands…"
                    : "Pending synchronization."}
          </p>
          {queuedCount > 0 ? (
            <p>
              {queuedCount} recorded command{queuedCount === 1 ? "" : "s"}{" "}
              {syncBlocked
                ? "preserved; synchronization blocked."
                : "waiting to synchronize in order."}
            </p>
          ) : null}
          {syncError ? <p>{syncError}</p> : null}
          <button
            type="button"
            className="referee-board-panel__action"
            disabled={busy || syncing || !online}
            onClick={() => void reload()}
          >
            {syncBlocked ? "Refresh match" : "Retry synchronization"}
          </button>
        </div>
      ) : null}

      {!inConsole && consoleAvailable ? (
        <button
          type="button"
          ref={openConsole}
          className="referee-board-panel__action referee-board-panel__console-entry"
          onClick={() => setConsoleContext(contextKey)}
        >
          Open match console
        </button>
      ) : null}

      <RefereeBoardCard
        onExitConsole={inConsole ? exitConsole : undefined}
        hideHero={Boolean(renderFixture && !inConsole)}
        scoreboardSupplement={inConsole ? consoleScoreboardSupplement : undefined}
        arabic={isArabic}
        minimumLabel={minimumLabel}
        home={model.home}
        away={model.away}
        phaseLabel={
          phase === "FULL_TIME" && timedOut
            ? "AUTOMATIC FINAL WHISTLE"
            : timedOut
              ? "CARD EXPIRED"
              : paused
                ? copy.paused
                : copy.phases[phase].toUpperCase()
        }
        live={live}
        paused={paused && !timedOut}
        clockLabel={model.clockLabel}
        stoppage={model.stoppage ? { label: model.stoppage.elapsedLabel, running: true } : null}
        timingSummary={<PeriodTimingSummary state={state} isArabic={isArabic} />}
        stoppageReasonControl={
          canRecord && state.stoppage ? (
            <>
              {!state.stoppage.reason && (
                <span className="referee-board-card__stoppage-history">{copy.reasonRunning}</span>
              )}
              <label>
                <span>{copy.optionalReason}</span>
                <select
                  value={stoppageReason || state.stoppage.reason || ""}
                  onChange={(event) =>
                    setStoppageReason(event.target.value as OfficiatingStoppageReason | "")
                  }
                  aria-label={copy.reason}
                >
                  <option value="">{copy.noReason}</option>
                  {Object.entries(copy.reasons).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {stoppageReason && stoppageReason !== state.stoppage.reason && (
                <button
                  type="button"
                  className="referee-board-card__pill"
                  disabled={busy}
                  onClick={() =>
                    run(
                      (expectedRevision) =>
                        api.stoppage(tournamentId, matchId, {
                          command: "SET_REASON",
                          stoppageId: state.stoppage!.id,
                          reason: stoppageReason,
                          commandKey: crypto.randomUUID(),
                          expectedRevision,
                        }),
                      () => setStoppageReason(""),
                    )
                  }
                >
                  {state.stoppage.reason ? copy.updateReason : copy.attachReason}
                </button>
              )}
            </>
          ) : null
        }
        events={model.timeline.map((item): RefereeBoardCardEvent => ({
          id: item.id,
          minute: item.minute,
          title: item.label,
          detail: item.detail,
          kind: item.kind,
        }))}
        pending={busy}
        clockControl={
          playingPeriod && canControl ? (
            <button
              type="button"
              className="referee-board-panel__action referee-board-card__emergency"
              disabled={busy}
              onClick={() =>
                run((revision) =>
                  api.period(tournamentId, matchId, {
                    command: paused ? "RESUME" : "PAUSE",
                    expectedRevision: revision,
                  }),
                )
              }
            >
              {paused ? copy.resume : copy.emergency}
            </button>
          ) : null
        }
        outOfPlay={
          <>
            {phase === "READY" && canControl && state.preparation ? (
              <RefereePreparation
                key={`${contextKey}:${state.preparation.savedRevision ?? "unsaved"}`}
                preparation={state.preparation}
                state={state}
                isArabic={isArabic}
                busy={busy}
                save={(preparation) =>
                  run((expectedRevision) =>
                    api.period(tournamentId, matchId, {
                      command: "SAVE_PREPARATION",
                      expectedRevision,
                      preparation,
                    }),
                  )
                }
                refresh={() => {
                  onSetupChanged?.();
                  void reload();
                }}
                kickOff={() =>
                  run(
                    (expectedRevision) =>
                      api.period(tournamentId, matchId, {
                        command: "KICKOFF",
                        expectedRevision,
                      }),
                    onSetupChanged,
                  )
                }
              />
            ) : (phase === "HALF_TIME" || phase === "ET_HALF_TIME") && canControl ? (
              <div className="referee-board-card__interval" dir={isArabic ? "rtl" : "ltr"}>
                <p>
                  <strong>{copy.interval}</strong>{" "}
                  {intervalRemaining > 0 ? (
                    <bdi aria-label={copy.interval}>{durationLabel(intervalRemaining)}</bdi>
                  ) : (
                    <span role="status">{copy.waits}</span>
                  )}
                </p>
                <button
                  type="button"
                  className="referee-board-panel__action"
                  disabled={busy || intervalRemaining > 0}
                  onClick={() =>
                    run((expectedRevision) =>
                      api.period(tournamentId, matchId, {
                        command: "START_SECOND_HALF",
                        expectedRevision,
                      }),
                    )
                  }
                >
                  {phase === "ET_HALF_TIME" ? copy.extraRestart : copy.restart}
                </button>
              </div>
            ) : phase === "FULL_TIME" ? (
              <>
                <p className="referee-board-panel__status" role="status">
                  {state.fixture.completed
                    ? "Official result recorded"
                    : state.shootoutInterruptedAt
                      ? "Shootout interrupted after 30 minutes without a recorded action. The genuine score and partial kick log are held for organizer resolution."
                      : state.deviceEvidencePending
                        ? "Original referee device evidence is still awaiting synchronization and closure. The recorded score remains provisional."
                        : canRecordShootout
                          ? "Extra time ended level. Record the penalty shootout result."
                          : awaitingKnockoutDecision
                            ? `Knockout decision window ends ${new Date(state.knockoutDecisionDeadlineAt!).toLocaleTimeString()}. The recorded score remains provisional.`
                            : missingShootout
                              ? "Provisional result. A recorded shootout is required to seal this knockout."
                              : "Provisional result. Official records update when the report seals."}
                </p>
                {state.deviceEvidencePending && state.viewer.role === "OFFICIAL" ? (
                  <button
                    type="button"
                    className="referee-board-panel__action"
                    disabled={busy || syncing || !online}
                    onClick={() => void closeRecording()}
                  >
                    Synchronize and close original device recording
                  </button>
                ) : null}
                <PenaltyShootoutControls
                  key={contextKey}
                  state={state}
                  busy={busy}
                  send={(shootoutCommand) =>
                    run((expectedRevision) =>
                      api.period(tournamentId, matchId, {
                        command: "SHOOTOUT",
                        expectedRevision,
                        shootoutCommand,
                      }),
                    )
                  }
                />
                {state.viewer.canStartExtraTime && state.rules?.extraTime ? (
                  <button
                    type="button"
                    className="referee-board-panel__action"
                    disabled={busy}
                    onClick={() =>
                      void run((expectedRevision) =>
                        api.period(tournamentId, matchId, {
                          command: "START_EXTRA_TIME",
                          expectedRevision,
                        }),
                      )
                    }
                  >
                    {state.rules.extraTime.mode === "GOLDEN_GOAL"
                      ? "Start golden-goal extra time (competition rule)"
                      : "Start extra time"}{" "}
                    · 2 × {state.rules.extraTime.halfDurationMinutes} min
                  </button>
                ) : null}
                {voidableGoal?.side ? (
                  <button
                    type="button"
                    className="referee-board-panel__action"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm("Void the decisive goal and resume extra time?")) {
                        void recordWithKey(
                          {
                            kind: "GOAL",
                            playerUserId: null,
                            correctsEventId: voidableGoal.id,
                            voidGoal: true,
                          },
                          voidableGoal.side!,
                        );
                      }
                    }}
                  >
                    Void decisive goal and resume
                  </button>
                ) : null}
                {state.report?.advancement ? (
                  <p className="referee-board-panel__status" role="status">
                    {state.fixture.completed ? "Official advancement" : "Provisional advancement"}:{" "}
                    {state.report.advancement.winnerSide === "HOME"
                      ? (state.fixture.home.name ?? "Home")
                      : (state.fixture.away.name ?? "Away")}{" "}
                    ·{" "}
                    {state.report.advancement.method === "ADVANCEMENT_BETTER_STATS"
                      ? "Better match statistics"
                      : state.report.advancement.method === "ADVANCEMENT_REFEREE_DECISION"
                        ? "Referee decision"
                        : "Coin toss"}
                  </p>
                ) : null}
                {state.viewer.canAnnounceWinner ? (
                  winnerOpen ? (
                    <div className="referee-board-panel__sheet">
                      <label className="referee-board-panel__field">
                        Advancing team
                        <select
                          value={winnerSide}
                          onChange={(event) => {
                            const side = event.target.value;
                            setWinnerSide(side === "HOME" || side === "AWAY" ? side : "");
                          }}
                        >
                          <option value="" disabled>
                            Choose team
                          </option>
                          <option value="HOME">{state.fixture.home.name ?? "Home"}</option>
                          <option value="AWAY">{state.fixture.away.name ?? "Away"}</option>
                        </select>
                      </label>
                      <label className="referee-board-panel__field">
                        Reason
                        <select
                          value={winnerReason}
                          onChange={(event) => {
                            const reason = refereeWinnerReasonSchema.safeParse(event.target.value);
                            setWinnerReason(reason.success ? reason.data : "");
                          }}
                        >
                          <option value="" disabled>
                            Choose reason
                          </option>
                          {refereeWinnerReasonSchema.options.map((reason) => (
                            <option key={reason} value={reason}>
                              {WINNER_REASONS[reason]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="referee-board-panel__field">
                        Note (optional)
                        <input
                          value={winnerNote}
                          maxLength={500}
                          onChange={(event) => setWinnerNote(event.target.value)}
                        />
                      </label>
                      <button
                        type="button"
                        className="referee-board-panel__action"
                        disabled={busy || !winnerSide || !winnerReason}
                        onClick={() => {
                          if (!winnerSide || !winnerReason) return;
                          void run(
                            (revision) =>
                              api.period(tournamentId, matchId, {
                                command: "ANNOUNCE_WINNER",
                                expectedRevision: revision,
                                announcement: {
                                  winnerSide,
                                  reason: winnerReason,
                                  note: winnerNote.trim() || undefined,
                                },
                              }),
                            () => setWinnerOpen(false),
                          );
                        }}
                      >
                        Confirm advancing team
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="referee-board-panel__action"
                      disabled={busy}
                      onClick={() => setWinnerOpen(true)}
                    >
                      Announce winner
                    </button>
                  )
                ) : null}
                {canCorrectReview && state.timeline.some((event) => event.kind === "GOAL") ? (
                  <button
                    type="button"
                    className="referee-board-panel__action"
                    disabled={busy}
                    onClick={(event) => focusEventSheet("GOAL", event.currentTarget)}
                  >
                    Correct goal attribution
                  </button>
                ) : null}
                {canSeal || canRecordShootout ? (
                  <div className="referee-board-panel__row">
                    {missingShootout ? (
                      <>
                        <label className="referee-board-panel__field">
                          <span>Home penalties</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={2}
                            value={homePenalties}
                            onChange={(event) => setHomePenalties(event.target.value)}
                          />
                        </label>
                        <label className="referee-board-panel__field">
                          <span>Away penalties</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={2}
                            value={awayPenalties}
                            onChange={(event) => setAwayPenalties(event.target.value)}
                          />
                        </label>
                      </>
                    ) : null}
                    <button
                      type="button"
                      className="referee-board-panel__action"
                      disabled={busy || (missingShootout && !validShootout)}
                      onClick={() =>
                        run(
                          (revision) =>
                            api.period(tournamentId, matchId, {
                              ...(canRecordShootout
                                ? { command: "FULL_TIME" }
                                : { command: "SEAL_REPORT" }),
                              ...(missingShootout && {
                                shootout: {
                                  home: Number(homePenalties),
                                  away: Number(awayPenalties),
                                },
                              }),
                              expectedRevision: revision,
                            }),
                          onSetupChanged,
                        )
                      }
                    >
                      {canRecordShootout
                        ? "Record shootout result for review"
                        : "Close & Seal Official Report"}
                    </button>
                  </div>
                ) : null}
              </>
            ) : null}
          </>
        }
        sheet={renderEventSheet(state, sheet)}
        hideSubstitution={!state.lineup.home.players.length && !state.lineup.away.players.length}
        onRecordEvent={canRecord ? focusEventSheet : undefined}
        onStartStoppage={
          canRecord && !stoppageRunning
            ? () =>
                run(
                  (revision) =>
                    api.stoppage(tournamentId, matchId, {
                      command: "START",
                      commandKey: crypto.randomUUID(),
                      expectedRevision: revision,
                    }),
                  () => setStoppageReason(""),
                )
            : undefined
        }
        onEndStoppage={
          canControl && stoppageRunning
            ? () =>
                run(
                  (revision) =>
                    api.stoppage(tournamentId, matchId, {
                      command: "END",
                      stoppageId: state.stoppage!.id,
                      commandKey: crypto.randomUUID(),
                      expectedRevision: revision,
                    }),
                  () => setStoppageReason(""),
                )
            : undefined
        }
        onOpenAddedTime={
          canRecord
            ? () => {
                if (!addedOpen) setAddedMinutes(Math.min(30, confirmedMinimum + 1));
                setAddedPhase(addedOpen ? null : phase);
              }
            : undefined
        }
        addedTimeControls={
          addedOpen && canRecord ? (
            <form
              className="referee-board-card__added"
              dir={isArabic ? "rtl" : "ltr"}
              onSubmit={(event) => {
                event.preventDefault();
                if (!busy && proposedMinimum >= confirmedMinimum && proposedMinimum <= 30)
                  void run(
                    (expectedRevision) =>
                      api.addedTime(tournamentId, matchId, {
                        minutes: proposedMinimum,
                        expectedRevision,
                      }),
                    () => setAddedPhase(null),
                  );
              }}
            >
              <p>
                {copy.logged}: <bdi>{durationLabel(loggedStoppageSeconds(state))}</bdi>
              </p>
              <div className="referee-board-card__stepper" dir="ltr">
                <button
                  type="button"
                  aria-label={copy.minus}
                  disabled={busy || proposedMinimum <= confirmedMinimum}
                  onClick={() => setAddedMinutes(proposedMinimum - 1)}
                >
                  −
                </button>
                <output aria-label={copy.minimum}>+{proposedMinimum}′</output>
                <button
                  type="button"
                  aria-label={copy.plus}
                  disabled={busy || proposedMinimum >= 30}
                  onClick={() => setAddedMinutes(proposedMinimum + 1)}
                >
                  +
                </button>
                <button type="submit" disabled={busy}>
                  {copy.announce}
                </button>
              </div>
            </form>
          ) : null
        }
        onOpenPeriodControls={
          canControl && playingPeriod ? () => setPeriodOpen((open) => !open) : undefined
        }
        periodControls={
          periodOpen && canControl && playingPeriod ? (
            <div
              className="referee-board-card__period-actions"
              dir={isArabic ? "rtl" : "ltr"}
              role="group"
              aria-label={copy.periods}
            >
              {phase === "FIRST_HALF" || phase === "ET_FIRST_HALF" ? (
                <button
                  type="button"
                  className="referee-board-panel__action"
                  disabled={busy || paused || stoppageRunning}
                  onClick={() =>
                    run(
                      (expectedRevision) =>
                        api.period(tournamentId, matchId, {
                          command: "END_FIRST_PERIOD",
                          expectedRevision,
                        }),
                      () => {
                        setPeriodOpen(false);
                        setAddedPhase(null);
                      },
                    )
                  }
                >
                  {phase === "ET_FIRST_HALF" ? copy.extraHalf : copy.half}
                </button>
              ) : (
                <button
                  type="button"
                  className="referee-board-panel__action"
                  disabled={busy}
                  onClick={() =>
                    run(
                      (expectedRevision) =>
                        api.period(tournamentId, matchId, {
                          command: "FULL_TIME",
                          expectedRevision,
                        }),
                      () => {
                        setPeriodOpen(false);
                        setAddedPhase(null);
                      },
                    )
                  }
                >
                  {copy.final}
                </button>
              )}
            </div>
          ) : null
        }
      />

      {error && error !== syncError ? (
        <p className="referee-board-panel__status" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
  function renderEventSheet(state: OfficiatingState, sheet: RefereeEventKind | null) {
    if (!sheet || (!canRecord && !(canCorrectReview && sheet === "GOAL"))) return null;
    const pickerPlayerLabel = (name: string | null) =>
      (state.privateFixtureId ? name?.replace(/^(.+) · (#\d+)$/, "$2 $1") : name) ??
      (isArabic ? "لاعب" : "Player");
    return (
      <>
        <div className="referee-board-panel__popup-scrim" aria-hidden="true" />
        <div
          ref={popup}
          tabIndex={-1}
          className="referee-board-panel__popup"
          role="dialog"
          aria-modal="true"
          aria-label={isArabic ? copy.actions[sheet] : `Record ${sheet}`}
          dir={isArabic ? "rtl" : "ltr"}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              if (!busy && !eventAwaiting) closeEventSheet();
            }
            if (event.key === "Tab") {
              const controls = Array.from(
                event.currentTarget.querySelectorAll<HTMLElement>(
                  "button:not(:disabled), select:not(:disabled), input:not(:disabled), summary",
                ),
              ).filter((control) => control.getClientRects().length);
              const next = event.shiftKey ? controls.at(-1) : controls[0];
              const edge = event.shiftKey ? controls[0] : controls.at(-1);
              if (!controls.length || document.activeElement === edge) {
                event.preventDefault();
                next?.focus();
              }
            }
          }}
        >
          <fieldset disabled={busy || eventAwaiting} className="referee-board-panel__popup-fields">
            <legend>{isArabic ? copy.actions[sheet] : `Record ${sheet.toLowerCase()}`}</legend>
            <div className="referee-board-panel__sides" role="tablist">
              {(["HOME", "AWAY"] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  role="tab"
                  aria-selected={sheetSide === side}
                  className="referee-board-panel__action"
                  onClick={() => {
                    setSheetSide(side);
                    setOutgoing(null);
                    setIncoming("");
                    setIncidentPlayer("");
                    setLinkedFoul("");
                    setScorer("");
                    setAssister("");
                    setCorrectsEventId("");
                  }}
                >
                  {side === "HOME"
                    ? (state.fixture.home.name ?? "Home")
                    : (state.fixture.away.name ?? "Away")}
                </button>
              ))}
            </div>
            {sheet === "CARD" ? (
              <div
                className="referee-board-panel__cards"
                role="radiogroup"
                aria-label={isArabic ? "نوع الورقة" : "Card"}
              >
                {(["WARNING", "YELLOW", "RED"] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    role="radio"
                    aria-checked={cardKind === kind}
                    className="referee-board-panel__action"
                    onClick={() => {
                      setCardKind(kind);
                      setLinkedFoul("");
                    }}
                  >
                    {isArabic
                      ? ({ WARNING: "تنبيه", YELLOW: "صفراء", RED: "حمراء" } as const)[kind]
                      : kind}
                  </button>
                ))}
              </div>
            ) : null}
            {sheet === "GOAL" ? (
              <div className="referee-board-panel__row">
                <label className="referee-board-panel__field">
                  <span>Goal</span>
                  <select
                    value={correctsEventId}
                    onChange={(event) => {
                      setCorrectsEventId(event.target.value);
                      setScorer("");
                      setAssister("");
                    }}
                  >
                    <option value="">
                      {canCorrectReview ? "Select a recorded goal" : "New goal"}
                    </option>
                    {state.timeline
                      .filter((event) => event.kind === "GOAL" && event.side === sheetSide)
                      .map((event) => (
                        <option key={event.id} value={event.id}>
                          {Math.floor(event.clockSeconds / 60)}′ {event.playerName ?? "Unknown"}
                        </option>
                      ))}
                  </select>
                </label>
                {!teamOnlyIncidents ? (
                  <>
                    <label className="referee-board-panel__field">
                      <span>{isArabic ? "مسجّل الهدف" : "Scorer"}</span>
                      <select
                        value={scorer}
                        onChange={(event) => {
                          setScorer(event.target.value);
                          setAssister("");
                        }}
                      >
                        <option value="">
                          {isArabic ? "مسجّل الهدف موش معروف" : "Unknown scorer"}
                        </option>
                        {(ownGoal
                          ? state.lineup[sheetSide === "HOME" ? "away" : "home"].players
                          : sideLineup.players
                        )
                          .filter((player) => correctsEventId || player.onField)
                          .map((player) => (
                            <option key={player.userId} value={player.userId}>
                              {pickerPlayerLabel(player.name)}
                            </option>
                          ))}
                      </select>
                    </label>
                    <details>
                      <summary>{isArabic ? "خيارات أخرى" : "More options"}</summary>
                      <label className="referee-board-panel__field">
                        <span>{isArabic ? "هدف في مرماه" : "Own goal"}</span>
                        <input
                          type="checkbox"
                          checked={ownGoal}
                          onChange={(event) => {
                            setOwnGoal(event.target.checked);
                            setScorer("");
                            setAssister("");
                          }}
                        />
                      </label>
                      {!ownGoal && scorer ? (
                        <label className="referee-board-panel__field">
                          <span>{isArabic ? "التمريرة الحاسمة" : "Assist"}</span>
                          <select
                            value={assister}
                            onChange={(event) => setAssister(event.target.value)}
                          >
                            <option value="">No recorded assist</option>
                            {sideLineup.players
                              .filter(
                                (player) =>
                                  player.userId !== scorer && (correctsEventId || player.onField),
                              )
                              .map((player) => (
                                <option key={player.userId} value={player.userId}>
                                  {pickerPlayerLabel(player.name)}
                                </option>
                              ))}
                          </select>
                        </label>
                      ) : null}
                    </details>
                  </>
                ) : null}
                <button
                  type="button"
                  className="referee-board-panel__action"
                  disabled={busy || (canCorrectReview && !correctsEventId)}
                  onClick={() =>
                    void recordWithKey({
                      kind: "GOAL",
                      playerUserId: scorer || null,
                      ownGoal,
                      assistUserId: assister || null,
                      ...(correctsEventId && { correctsEventId }),
                    })
                  }
                >
                  {correctsEventId
                    ? isArabic
                      ? "صحّح المسجّل"
                      : "Correct attribution"
                    : isArabic
                      ? "سجّل الهدف"
                      : "Record goal"}
                </button>
              </div>
            ) : (
              <>
                {sheet === "SUB" ? (
                  <>
                    <label className="referee-board-panel__field">
                      <span>{isArabic ? "يخرج" : "Off"}</span>
                      <select
                        value={outgoing ?? ""}
                        onChange={(event) => {
                          setOutgoing(event.target.value || null);
                          setIncoming("");
                        }}
                      >
                        <option value="">{isArabic ? "اختار لاعب" : "Choose player"}</option>
                        {onField.map((player) => (
                          <option key={player.userId} value={player.userId}>
                            {pickerPlayerLabel(player.name)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="referee-board-panel__field">
                      <span>{isArabic ? "يدخل" : "On"}</span>
                      <select
                        disabled={!outgoing}
                        value={incoming}
                        onChange={(event) => setIncoming(event.target.value)}
                      >
                        <option value="">{isArabic ? "اختار لاعب" : "Choose player"}</option>
                        {bench.map((player) => (
                          <option key={player.userId} value={player.userId}>
                            {pickerPlayerLabel(player.name)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                ) : teamOnlyIncidents ? (
                  <p className="referee-board-panel__status">
                    {isArabic ? "للفريق فقط، من غير لاعب" : "Team only · no player"}
                  </p>
                ) : (
                  <label className="referee-board-panel__field">
                    <span>{isArabic ? "اللاعب" : "Player"}</span>
                    <select
                      value={incidentPlayer}
                      onChange={(event) => {
                        setIncidentPlayer(event.target.value);
                        setLinkedFoul("");
                      }}
                    >
                      <option value="">{isArabic ? "اختار لاعب" : "Choose player"}</option>
                      {incidentPlayers.map((player) => (
                        <option key={player.userId} value={player.userId}>
                          {pickerPlayerLabel(player.name)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {sheet === "CARD" && cardKind !== "WARNING" && linkableFouls.length > 0 ? (
                  <label className="referee-board-panel__field">
                    <span>{isArabic ? "الخطأ المرتبط" : "Linked foul"}</span>
                    <select
                      value={linkedFoul}
                      onChange={(event) => setLinkedFoul(event.target.value)}
                    >
                      <option value="">{isArabic ? "بلا خطأ مرتبط" : "No linked foul"}</option>
                      {linkableFouls.map((foul) => (
                        <option key={foul.id} value={foul.id}>
                          {
                            PERIOD_LABEL[
                              foul.periodNumber === 1
                                ? "FIRST_HALF"
                                : foul.periodNumber === 2
                                  ? "SECOND_HALF"
                                  : foul.periodNumber === 3
                                    ? "ET_FIRST_HALF"
                                    : "ET_SECOND_HALF"
                            ]
                          }{" "}
                          {Math.floor(foul.clockSeconds / 60)}′
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <button
                  type="button"
                  className="referee-board-panel__action"
                  disabled={
                    sheet === "SUB"
                      ? !outgoing || !incoming
                      : !teamOnlyIncidents &&
                        !incidentPlayers.some((player) => player.userId === incidentPlayer)
                  }
                  onClick={() =>
                    void recordWithKey(
                      sheet === "SUB"
                        ? { kind: "SUB", playerUserId: outgoing, incomingUserId: incoming }
                        : {
                            kind: sheet,
                            playerUserId: teamOnlyIncidents ? null : incidentPlayer,
                            ...(sheet === "CARD" && { foulEventId: linkedFoul || null }),
                          },
                    )
                  }
                >
                  {isArabic
                    ? ({ FOUL: "سجّل الخطأ", CARD: "سجّل الورقة", SUB: "أكّد التبديل" } as const)[
                        sheet
                      ]
                    : (
                        {
                          FOUL: "Record foul",
                          CARD: "Save card",
                          SUB: "Confirm substitution",
                        } as const
                      )[sheet]}
                </button>
              </>
            )}
          </fieldset>
          {error ? (
            <p className="referee-board-panel__status" role="alert">
              {error}
            </p>
          ) : null}
          {eventAwaiting ? (
            <button
              type="button"
              className="referee-board-panel__action"
              disabled={busy || syncing || !online}
              onClick={() => void reload()}
            >
              {syncBlocked
                ? isArabic
                  ? "حدّث الماتش"
                  : "Refresh match"
                : isArabic
                  ? "عاود المزامنة"
                  : "Retry sync"}
            </button>
          ) : null}
          <button
            type="button"
            className="referee-board-panel__action"
            disabled={busy || (eventAwaiting && !syncBlocked)}
            onClick={closeEventSheet}
          >
            {eventAwaiting && syncBlocked
              ? isArabic
                ? "ارجع للوحة الحكم"
                : "Back to Board"
              : isArabic
                ? "إلغاء"
                : "Cancel"}
          </button>
        </div>
      </>
    );
  }
  const console = (
    <RefereeConsole key={contextKey} focused={inConsole} onExit={exitConsole}>
      {boardContent}
    </RefereeConsole>
  );
  return renderFixture ? renderFixture(console, presentation) : console;
}

/** Suggests opted-in officials while allowing an organizer to enter any HOOMA username. */
function RefereeAppointmentPicker({
  api,
  candidates,
  search,
  initialUsername,
  busy,
  isArabic,
  onInvite,
}: {
  api: RefereeBoardApi;
  candidates?: readonly MatchRefereeCandidate[] | undefined;
  search?: SearchRefereeUsers | undefined;
  initialUsername?: string | undefined;
  busy: boolean;
  isArabic: boolean;
  onInvite: (username: string) => Promise<BoardCommandOutcome>;
}) {
  const [page, setPage] = useState<RefereeDirectoryPage>({
    items: [],
    nextCursor: null,
  });
  const [cursor, setCursor] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [username, setUsername] = useState(initialUsername ?? "");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    void api.refereeDirectory(cursor, controller.signal).then(
      (response) => {
        if (controller.signal.aborted) return;
        setPage((current) => ({
          ...response,
          items: cursor
            ? [
                ...new Map(
                  [...current.items, ...response.items].map((item) => [item.username, item]),
                ).values(),
              ]
            : response.items,
        }));
        setLoading(false);
      },
      () => {
        if (controller.signal.aborted) return;
        setFailed(true);
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [api, cursor, attempt]);

  const selectReferee = (selected: string) => {
    if (!selected || busy) return;
    setUsername(selected);
    void onInvite(selected);
  };

  return (
    <form
      className="referee-board-panel__row"
      onSubmit={(event) => {
        event.preventDefault();
        if (username && !busy) void onInvite(username);
      }}
    >
      <MatchRefereeCandidates
        candidates={candidates}
        username={username}
        onChange={selectReferee}
        disabled={busy}
      />
      {search ? (
        <RefereeUserSearch
          search={search}
          selectedUsername={username}
          onSelect={selectReferee}
          disabled={busy}
        />
      ) : null}
      {page.items.length ? (
        <label className="hooma-field">
          <span>{isArabic ? "اختار حكم باش تبعثلو دعوة" : "Choose a referee to invite"}</span>
          <select
            value={page.items.some((item) => item.username === username) ? username : ""}
            onChange={(event) => selectReferee(event.target.value)}
            disabled={busy}
          >
            <option value="">{isArabic ? "اختار حكم" : "Choose a referee"}</option>
            {page.items.map((item) => (
              <option key={item.username} value={item.username}>
                {item.displayName}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="hooma-field">
        <span>{isArabic ? "اسم المستخدم متاع الحكم" : "Referee HOOMA username"}</span>
        <input
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoComplete="off"
          maxLength={65}
          placeholder="@username"
          dir="ltr"
          disabled={busy}
        />
      </label>
      {loading ? <p role="status">{isArabic ? "نحمّلوا الحكّام…" : "Loading referees…"}</p> : null}
      {failed ? (
        <button
          type="button"
          className="referee-board-panel__action"
          onClick={() => setAttempt((value) => value + 1)}
        >
          {isArabic ? "عاود حمّل الحكّام" : "Retry referee list"}
        </button>
      ) : null}
      {!loading && !failed && page.items.length === 0 ? (
        <p>
          {isArabic
            ? "ما فمّاش حكّام في القائمة. اكتب اسم مستخدم من HOOMA."
            : "No opted-in referees are listed. You can enter a HOOMA username."}
        </p>
      ) : null}
      {!loading && !failed && page.nextCursor ? (
        <button
          type="button"
          className="referee-board-panel__action"
          onClick={() => setCursor(page.nextCursor ?? undefined)}
        >
          {isArabic ? "حكّام آخرين" : "More referees"}
        </button>
      ) : null}
      <button type="submit" className="referee-board-panel__action" disabled={busy || !username}>
        {isArabic ? "ابعث دعوة" : "Send invitation"}
      </button>
    </form>
  );
}

function eventPayload(
  input: {
    kind: RefereeEventKind;
    playerUserId: string | null;
    incomingUserId?: string | null;
    foulEventId?: string | null;
    assistUserId?: string | null;
    ownGoal?: boolean;
    correctsEventId?: string;
    voidGoal?: true;
  },
  side: "HOME" | "AWAY",
  cardKind: CardKind,
) {
  if (input.kind === "SUB") {
    return {
      kind: "SUB" as const,
      side,
      playerUserId: input.playerUserId,
      incomingUserId: input.incomingUserId ?? null,
    };
  }
  if (input.kind === "CARD") {
    return {
      kind: "CARD" as const,
      side,
      cardKind,
      playerUserId: input.playerUserId,
      foulEventId: input.foulEventId ?? null,
    };
  }
  if (input.kind === "GOAL") {
    return {
      kind: "GOAL" as const,
      side,
      playerUserId: input.playerUserId,
      ownGoal: input.ownGoal ?? false,
      ...(input.voidGoal === true ? { voidGoal: true as const } : {}),
      assistUserId: input.assistUserId ?? null,
      ...(input.correctsEventId && { correctsEventId: input.correctsEventId }),
    };
  }
  return { kind: input.kind, side, playerUserId: input.playerUserId };
}

function isPrivateTeamOnly(state: OfficiatingState) {
  return Boolean(
    state.privateFixtureId &&
    !state.lineup.home.players.length &&
    !state.lineup.away.players.length,
  );
}

function toCardModel(state: OfficiatingState, liveExtraSeconds: number, isArabic: boolean) {
  const copy = isArabic ? liveRefereeArabic : liveRefereeEnglish;
  const showOnFieldCounts = Boolean(state.kickedOffAt) && !isPrivateTeamOnly(state);
  const scheduled = state.fixture.scheduledAt ? new Date(state.fixture.scheduledAt) : null;
  const kickoffLabel = [scheduled?.toLocaleString(), state.fixture.venueLabel]
    .filter(Boolean)
    .join(" · ");
  return {
    home: {
      name: state.fixture.home.name ?? "Home",
      badgeUrl: state.fixture.home.badgeUrl,
      score: state.abandoned ? null : state.score.home,
      ...(showOnFieldCounts &&
        state.lineup.home.frozen && {
          onFieldCount: state.lineup.home.players.filter((player) => player.onField).length,
        }),
    },
    away: {
      name: state.fixture.away.name ?? "Away",
      badgeUrl: state.fixture.away.badgeUrl,
      score: state.abandoned ? null : state.score.away,
      ...(showOnFieldCounts &&
        state.lineup.away.frozen && {
          onFieldCount: state.lineup.away.players.filter((player) => player.onField).length,
        }),
    },
    periodLabel: state.abandoned
      ? isArabic
        ? "المباراة توقفت"
        : "Abandoned"
      : (isArabic ? PERIOD_LABEL_AR : PERIOD_LABEL)[state.phase],
    clockLabel: refereeClockLabel(state, liveExtraSeconds),
    clockNote: state.clockRunning
      ? "Running match clock"
      : state.phase === "READY"
        ? "Before kickoff"
        : "Clock stopped",
    refereeName: state.assignment?.officialName ?? "No official yet",
    kickoffLabel,
    stoppage: state.stoppage
      ? {
          elapsedLabel: `${Math.floor((state.stoppage.elapsedSeconds + liveExtraSeconds) / 60)}:${String((state.stoppage.elapsedSeconds + liveExtraSeconds) % 60).padStart(2, "0")}`,
        }
      : null,
    timeline: state.timeline.map((event) => ({
      id: event.id,
      minute: `${Math.floor(event.clockSeconds / 60)}'`,
      label: isArabic
        ? copy.actions[event.kind]
        : event.kind === "SUB"
          ? "Substitution"
          : event.kind === "CARD"
            ? "Card"
            : event.kind === "FOUL"
              ? "Foul"
              : event.ownGoal
                ? "Own goal"
                : "Goal",
      detail:
        event.kind === "SUB"
          ? `${event.playerName ?? "Player"} off · ${event.incomingName ?? "Player"} on`
          : event.kind === "CARD"
            ? `${event.secondCaution ? "Second caution · sent off" : (event.cardKind ?? "")} · ${event.playerName ?? "Player"}`
            : [
                event.playerName ?? "Unnamed",
                event.assistName ? `Assist: ${event.assistName}` : "",
                event.corrected ? "Corrected" : "",
              ]
                .filter(Boolean)
                .join(" · "),
      kind: event.kind,
    })),
  };
}

/** Show only periods with authoritative timing facts; an old missing minimum is not zero. */
function PeriodTimingSummary({ state, isArabic }: { state: OfficiatingState; isArabic: boolean }) {
  const copy = isArabic ? liveRefereeArabic : liveRefereeEnglish;
  const history = state.announcedAddedMinutesByPeriod;
  const currentPeriod =
    state.phase === "FIRST_HALF" || state.phase === "HALF_TIME"
      ? 1
      : state.phase === "SECOND_HALF"
        ? 2
        : state.phase === "ET_FIRST_HALF" || state.phase === "ET_HALF_TIME"
          ? 3
          : state.phase === "ET_SECOND_HALF"
            ? 4
            : null;
  const periods = [
    {
      number: 1,
      label: copy.phases.FIRST_HALF,
      loss: state.stoppageTotals.firstHalfSeconds,
      announced: history?.firstHalf,
    },
    {
      number: 2,
      label: copy.phases.SECOND_HALF,
      loss: state.stoppageTotals.secondHalfSeconds,
      announced: history?.secondHalf,
    },
    {
      number: 3,
      label: copy.phases.ET_FIRST_HALF,
      loss: state.stoppageTotals.extraTimeFirstHalfSeconds,
      announced: history?.extraTimeFirstHalf,
    },
    {
      number: 4,
      label: copy.phases.ET_SECOND_HALF,
      loss: state.stoppageTotals.extraTimeSecondHalfSeconds,
      announced: history?.extraTimeSecondHalf,
    },
  ].filter(
    (period) =>
      period.number === currentPeriod || period.announced != null || (period.loss ?? 0) > 0,
  );
  if (!periods.length) return null;
  return (
    <dl className="referee-board-card__timing" aria-label="Period timing">
      {state.rules?.regulation && (
        <div dir={isArabic ? "rtl" : "ltr"}>
          <dt>{isArabic ? "الوقت القانوني" : "Regulation"}</dt>
          <dd>
            <bdi>{`2 × ${state.rules.periodSeconds / 60}`}</bdi> {isArabic ? "دق" : "min"}
          </dd>
        </div>
      )}
      {state.phase === "HALF_TIME" && state.matchToss && (
        <div dir={isArabic ? "rtl" : "ltr"}>
          <dt>{isArabic ? "بداية الشوط الثاني" : "Second-half kickoff"}</dt>
          <dd>
            <bdi>
              {state.matchToss.secondKickoff === "HOME"
                ? state.fixture.home.name
                : state.fixture.away.name}
            </bdi>
          </dd>
        </div>
      )}

      {periods.map((period) => {
        const announced =
          period.number === currentPeriod && state.announcedAddedMinutes > 0
            ? state.announcedAddedMinutes
            : period.announced;
        return (
          <div key={period.number} dir={isArabic ? "rtl" : "ltr"}>
            <dt>{period.label}</dt>
            <dd>
              {period.loss != null ? `${copy.logged}: ${durationLabel(period.loss)}` : null}
              {announced != null ? (
                <span>
                  {" "}
                  · {copy.minimum}: +{announced}′
                </span>
              ) : null}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
