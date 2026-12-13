import { useLayoutEffect, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { TeamBadge } from "@hooma/ui";
import type { TournamentMatch } from "@hooma/contracts/tournaments";
import { useHoomaFrontend } from "../context";
import { createTournamentsApi } from "./api";
import {
  BRACKET_SCALE,
  CARD_HEIGHT,
  CARD_WIDTH,
  bracketLayout,
  clampScale,
  fitScale,
  matchKind,
  matchStatus,
  sideText,
  totalRoundsOf,
  type Entries,
} from "./tournament-bracket";
import { formatLabel, roundLabel, currentRound, groupRounds } from "./tournament-format";
import { readReturnState, type ReturnState } from "./tournament-navigation";
import { useTournamentDetail } from "./use-tournament-detail";
import "./tournaments.css";

/** Room above the columns for their round titles, inside the scaled plane. */
const HEADER = 30;

/** What the full bracket remembers for this tournament while the viewer is away (a fixture, another route). */
interface ViewMemory {
  scale?: number | undefined;
  left?: number | undefined;
  top?: number | undefined;
  round?: number | undefined;
  scrollY?: number | undefined;
}

function memoryKey(tournamentId: string) {
  return `hooma.tournament-bracket.${tournamentId}`;
}

function readMemory(tournamentId: string): ViewMemory {
  try {
    const raw = window.sessionStorage.getItem(memoryKey(tournamentId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const number = (value: unknown) =>
      typeof value === "number" && Number.isFinite(value) ? value : undefined;
    return {
      scale: number(parsed.scale),
      left: number(parsed.left),
      top: number(parsed.top),
      round: number(parsed.round),
      scrollY: number(parsed.scrollY),
    };
  } catch {
    return {};
  }
}

function writeMemory(tournamentId: string, memory: ViewMemory) {
  try {
    window.sessionStorage.setItem(memoryKey(tournamentId), JSON.stringify(memory));
  } catch {
    // Storage can be unavailable (private mode); the view then simply opens fitted.
  }
}

export function TournamentFullBracketPage({ tournamentId }: { tournamentId: string }) {
  return <FullBracket key={tournamentId} tournamentId={tournamentId} />;
}

function FullBracket({ tournamentId }: { tournamentId: string }) {
  const { transport } = useHoomaFrontend();
  const tournaments = useMemo(() => createTournamentsApi(transport), [transport]);
  const { detail, error, reload, retryable } = useTournamentDetail(tournaments, tournamentId);
  const location = useLocation();
  const navigate = useNavigate();
  const incoming = readReturnState(location.state);
  const remembered = useRef<ViewMemory>(readMemory(tournamentId));
  const viewport = useRef<HTMLDivElement>(null);
  const scaleNow = useRef(1);
  const [scale, setScale] = useState(remembered.current.scale ?? 1);
  const [fitted, setFitted] = useState(false);
  const restored = useRef(false);
  const layout = useMemo(() => (detail ? bracketLayout(detail.matches) : null), [detail]);

  // The round the viewer had open: from the navigation that opened this view, else from memory, else the
  // round that needs attention, as on the tournament page.
  const round =
    incoming.round ??
    remembered.current.round ??
    (detail ? currentRound(groupRounds(detail.matches)) : 1);

  // Open at a fit width, unless a previous visit left its own zoom and pan in memory.
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!layout || !element || fitted) return;
    if (remembered.current.scale === undefined) {
      setScale(fitScale(layout.width, element.clientWidth));
    }
    setFitted(true);
  }, [layout, fitted]);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element || !fitted || restored.current) return;
    restored.current = true;
    element.scrollLeft = remembered.current.left ?? 0;
    element.scrollTop = remembered.current.top ?? 0;
  }, [fitted, scale]);

  useEffect(() => {
    scaleNow.current = scale;
  }, [scale]);

  function remember(nextRound: number | undefined = round) {
    const element = viewport.current;
    writeMemory(tournamentId, {
      scale: scaleNow.current,
      left: element?.scrollLeft ?? 0,
      top: element?.scrollTop ?? 0,
      round: nextRound,
      scrollY: incoming.scrollY ?? remembered.current.scrollY,
    });
  }

  // Leaving the page by any route keeps the view.
  useEffect(() => {
    return () => {
      const element = viewport.current;
      writeMemory(tournamentId, {
        scale: scaleNow.current,
        left: element?.scrollLeft ?? 0,
        top: element?.scrollTop ?? 0,
        round: remembered.current.round,
        scrollY: remembered.current.scrollY,
      });
    };
  }, [tournamentId]);

  function close() {
    remember();
    const scrollY = incoming.scrollY ?? remembered.current.scrollY;
    const target: ReturnState = {
      tab: "bracket",
      round,
      ...(scrollY !== undefined ? { scrollY } : {}),
      focus: "full-bracket",
    };
    navigate(`/tournaments/${encodeURIComponent(tournamentId)}`, { state: target });
  }

  if (!detail) {
    return (
      <div className="page tournaments-page">
        <div className="hooma-lane--content tournaments-stack" aria-busy={!error}>
          {error ? (
            <>
              <div className="error-box" role="alert">
                {error}
              </div>
              {retryable ? (
                <button
                  type="button"
                  className="hooma-outline-control hooma-action"
                  onClick={reload}
                >
                  Try again
                </button>
              ) : null}
            </>
          ) : (
            <div className="tournaments-skeleton" aria-hidden="true" />
          )}
          <button type="button" className="hooma-outline-control hooma-action" onClick={close}>
            Close
          </button>
        </div>
      </div>
    );
  }

  const entries: Entries = new Map(detail.entries.map((entry) => [entry.id, entry]));
  const totalRounds = totalRoundsOf(detail.matches);
  const rounds = groupRounds(detail.matches).map(([number]) => number);

  return (
    <div className="page tournaments-page">
      <div className="hooma-lane--content tournaments-stack tournament-full">
        <header className="tournament-full__bar">
          <div>
            <p className="tournament-full__eyebrow">
              {detail.name} · {formatLabel(detail.format)}
            </p>
            <h1>Full bracket</h1>
          </div>
          <button
            type="button"
            className="tournament-full__x"
            aria-label="Close full bracket"
            onClick={close}
          >
            ×
          </button>
        </header>

        {layout ? (
          <>
            <p className="muted">Follow each winner into the next round.</p>
            <div
              ref={viewport}
              className="tournament-full__viewport"
              role="region"
              aria-label="Bracket diagram. Scroll to pan."
              tabIndex={0}
            >
              <div
                className="tournament-full__sizer"
                style={{
                  width: layout.width * scale,
                  height: (layout.height + HEADER) * scale,
                }}
              >
                <div
                  className="tournament-full__canvas"
                  style={{
                    width: layout.width,
                    height: layout.height + HEADER,
                    transform: `scale(${scale})`,
                  }}
                >
                  {rounds.map((number) => {
                    const card = layout.cards.find((item) => item.match.round === number);
                    return (
                      <span
                        key={`title-${number}`}
                        className={
                          number === totalRounds
                            ? "tournament-full__round tournament-full__round--final"
                            : "tournament-full__round"
                        }
                        style={{ left: card?.x ?? 0, top: 0, width: CARD_WIDTH }}
                      >
                        {roundLabel(number, totalRounds)}
                      </span>
                    );
                  })}
                  <svg
                    className="tournament-full__links"
                    width={layout.width}
                    height={layout.height + HEADER}
                    aria-hidden="true"
                  >
                    {layout.links.map((link) => (
                      <path
                        key={link.key}
                        d={link.path}
                        transform={`translate(0 ${HEADER})`}
                        className={link.confirmed ? "is-confirmed" : "is-open"}
                      />
                    ))}
                  </svg>
                  {layout.cards.map((card) => (
                    <BracketNode
                      key={card.match.id}
                      match={card.match}
                      tournamentId={tournamentId}
                      entries={entries}
                      totalRounds={totalRounds}
                      round={round}
                      style={{ left: card.x, top: card.y + HEADER }}
                      onOpen={() => remember()}
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="tournament-full__controls">
              <button
                type="button"
                aria-label="Zoom out"
                disabled={scale <= BRACKET_SCALE.min}
                onClick={() => setScale((now) => clampScale(now - BRACKET_SCALE.step))}
              >
                −
              </button>
              <button
                type="button"
                onClick={() =>
                  setScale(fitScale(layout.width, viewport.current?.clientWidth ?? layout.width))
                }
              >
                Fit bracket
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                disabled={scale >= BRACKET_SCALE.max}
                onClick={() => setScale((now) => clampScale(now + BRACKET_SCALE.step))}
              >
                +
              </button>
              <button type="button" onClick={close}>
                Close
              </button>
            </div>
            <p className="muted">Open any matchup for its match details.</p>
          </>
        ) : (
          <div className="tournaments-registration">
            <p>
              {detail.acceptedTeams} of {detail.maxTeams} teams accepted.
            </p>
            <p className="muted">The bracket appears when the organizer starts the tournament.</p>
            <button type="button" className="hooma-outline-control hooma-action" onClick={close}>
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** One matchup as a node of the diagram. It opens the same fixture route as the round-by-round view. */
function BracketNode({
  match,
  tournamentId,
  entries,
  totalRounds,
  round,
  style,
  onOpen,
}: {
  match: TournamentMatch;
  tournamentId: string;
  entries: Entries;
  totalRounds: number;
  round: number;
  style: { left: number; top: number };
  onOpen: () => void;
}) {
  const kind = matchKind(match);
  const status = matchStatus(match, kind);
  const rows = (["home", "away"] as const).map((side) => {
    const entryId = side === "home" ? match.homeEntryId : match.awayEntryId;
    const entry = entryId ? entries.get(entryId) : undefined;
    const text = sideText(match, side, entries, totalRounds);
    const name = entry ? (entry.team?.name ?? "Unavailable team") : null;
    const score =
      kind === "played"
        ? String(side === "home" ? match.homeScore : match.awayScore)
        : kind === "bye"
          ? ""
          : "–";
    return { side, entry, name, placeholder: text.placeholder, score };
  });
  const label = rows.map((row) => row.name ?? row.placeholder).join(" vs ");
  return (
    <Link
      to={`/tournaments/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(match.id)}`}
      state={{
        returnTo: `/tournaments/${encodeURIComponent(tournamentId)}/bracket`,
        returnState: { round },
      }}
      onClick={onOpen}
      className={`tournament-node tournament-node--${kind} tournament-node--${status.tone}`}
      style={{ ...style, width: CARD_WIDTH, height: CARD_HEIGHT }}
      aria-label={`${roundLabel(match.round, totalRounds)} ${match.position}: ${label}. ${status.label}.`}
      data-match-id={match.id}
    >
      <span className="tournament-node__status">{status.label}</span>
      {rows.map((row) => (
        <span key={row.side} className="tournament-node__side">
          {row.entry ? (
            <TeamBadge
              name={row.name ?? ""}
              src={row.entry.team?.badgeUrl ?? null}
              className="tournament-node__crest"
            />
          ) : (
            <span
              className="tournament-node__crest tournament-node__crest--open"
              aria-hidden="true"
            >
              ?
            </span>
          )}
          <span className={row.name ? "tournament-node__name" : "tournament-node__name is-open"}>
            {row.name ?? row.placeholder}
          </span>
          <b className="tournament-node__score">{row.score}</b>
        </span>
      ))}
    </Link>
  );
}
