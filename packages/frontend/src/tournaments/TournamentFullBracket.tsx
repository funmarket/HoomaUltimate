import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { TeamBadge } from "@hooma/ui/team";
import type { TournamentMatch } from "@hooma/contracts/tournaments";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { createTournamentsApi } from "./api";
import {
  BRACKET_SCALE,
  CARD_HEIGHT,
  CARD_WIDTH,
  drawnLayout,
  clampScale,
  fitScale,
  matchKind,
  matchStatus,
  matchTitle,
  shootoutOf,
  sideText,
  totalRoundsOf,
  type Entries,
} from "./tournament-bracket";
import { useTeamsText } from "../teams/use-teams-text";
import { formatLabel, roundLabel, currentRound, groupRounds } from "./tournament-format";
import { readReturnState, type ReturnState } from "./tournament-navigation";
import { useTournamentDetail } from "./use-tournament-detail";
import {
  bracketMemoryKey,
  readBracketMemory,
  writeBracketMemory,
} from "./tournament-bracket-memory";
import "./tournaments.css";
import "./tournament-bracket.css";

/** Room above the columns for their round titles, inside the scaled plane. */
const HEADER = 30;

export function TournamentFullBracketPage({ tournamentId }: { tournamentId: string }) {
  const scope = bracketMemoryKey(useIdentityScope(), tournamentId);
  return <FullBracket key={scope} tournamentId={tournamentId} storageKey={scope} />;
}

/** Fits the whole diagram: by width, and by the height the viewport may take on a phone. */
function overviewScale(layout: { width: number; height: number }, element: HTMLElement): number {
  const availableHeight = element.clientHeight - 24;
  return fitScale(layout.width, element.clientWidth - 24, layout.height + HEADER, availableHeight);
}

function FullBracket({ tournamentId, storageKey }: { tournamentId: string; storageKey: string }) {
  const t = useTeamsText();
  const { transport } = useHoomaFrontend();
  const tournaments = useMemo(() => createTournamentsApi(transport), [transport]);
  const { detail, error, reload, retryable } = useTournamentDetail(tournaments, tournamentId);
  const location = useLocation();
  const navigate = useNavigate();
  const incoming = readReturnState(location.state);
  const [remembered] = useState(() => readBracketMemory(storageKey));
  const viewport = useRef<HTMLDivElement>(null);
  const scaleNow = useRef(1);
  const [scale, setScale] = useState(
    remembered.scale === undefined ? 1 : clampScale(remembered.scale),
  );
  const [fitted, setFitted] = useState(false);
  const [overview, setOverview] = useState<number>(BRACKET_SCALE.min);
  const restored = useRef(false);
  // No fixtures yet (registration): there is no diagram to draw, so the page shows the registration status.
  const layout = useMemo(() => (detail ? drawnLayout(detail.matches) : null), [detail]);

  // The round the viewer had open: from the navigation that opened this view, else from memory, else the
  // round that needs attention, as on the tournament page.
  const round =
    incoming.round ?? remembered.round ?? (detail ? currentRound(groupRounds(detail.matches)) : 1);

  // Open at a fit width, unless a previous visit left its own zoom and pan in memory.
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!layout || !element || fitted) return;
    if (remembered.scale === undefined) {
      setScale(overviewScale(layout, element));
    }
    setOverview(overviewScale(layout, element));
    setFitted(true);
  }, [layout, fitted, remembered.scale]);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element || !fitted || restored.current) return;
    restored.current = true;
    element.scrollLeft = remembered.left ?? 0;
    element.scrollTop = remembered.top ?? 0;
  }, [fitted, scale, remembered.left, remembered.top]);

  useLayoutEffect(() => {
    scaleNow.current = scale;
  }, [scale]);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!fitted || !element) return;
    return () => {
      writeBracketMemory(storageKey, {
        ...readBracketMemory(storageKey),
        scale: scaleNow.current,
        left: element.scrollLeft,
        top: element.scrollTop,
      });
    };
  }, [fitted, storageKey]);

  useLayoutEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  function remember(nextRound: number | undefined = round) {
    const element = viewport.current;
    writeBracketMemory(storageKey, {
      ...readBracketMemory(storageKey),
      scale: scaleNow.current,
      left: element?.scrollLeft ?? 0,
      top: element?.scrollTop ?? 0,
      round: nextRound,
      scrollY: incoming.scrollY ?? remembered.scrollY,
    });
  }

  function close() {
    if (viewport.current) remember();
    const scrollY = incoming.scrollY ?? remembered.scrollY;
    const target: ReturnState = {
      tab: "bracket",
      round,
      ...(scrollY !== undefined ? { scrollY } : {}),
      focus: "full-bracket",
    };
    navigate(`/tournaments/${encodeURIComponent(tournamentId)}`, { replace: true, state: target });
  }

  if (!detail) {
    return (
      <div className="page tournaments-page tournament-full-screen">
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
                  {t("tryAgain")}
                </button>
              ) : null}
            </>
          ) : (
            <div className="tournaments-skeleton" aria-hidden="true" />
          )}
          <button type="button" className="hooma-outline-control hooma-action" onClick={close}>
            {t("close")}
          </button>
        </div>
      </div>
    );
  }

  const entries: Entries = new Map(detail.entries.map((entry) => [entry.id, entry]));
  const totalRounds = totalRoundsOf(detail.matches);
  const rounds = groupRounds(detail.matches).map(([number]) => number);

  return (
    <div className="page tournaments-page tournament-full-screen">
      <div className="hooma-lane--content tournaments-stack tournament-full">
        <header className="tournament-full__bar">
          <div>
            <p className="tournament-full__eyebrow">
              {detail.name} · {formatLabel(t, detail.format)}
            </p>
            <h1>{t("fullBracket")}</h1>
          </div>
          <button
            type="button"
            className="tournament-full__x"
            aria-label={t("fullBracketClose")}
            onClick={close}
          >
            ×
          </button>
        </header>

        {layout ? (
          <>
            <p className="muted">{t("fullBracketHint")}</p>
            <div
              ref={viewport}
              className="tournament-full__viewport"
              role="region"
              aria-label={t("bracketDiagram")}
              tabIndex={0}
              dir="ltr"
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
                        className="tournament-full__round"
                        style={{ left: card?.x ?? 0, top: 0, width: CARD_WIDTH }}
                      >
                        {roundLabel(t, number, totalRounds)}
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
                aria-label={t("zoomOut")}
                disabled={scale <= overview + 0.001}
                onClick={() =>
                  setScale((now) => Math.max(overview, clampScale(now - BRACKET_SCALE.step)))
                }
              >
                −
              </button>
              <button
                type="button"
                onClick={() => {
                  const element = viewport.current;
                  if (!element) return;
                  const fit = overviewScale(layout, element);
                  setOverview(fit);
                  setScale(fit);
                  element.scrollLeft = 0;
                  element.scrollTop = 0;
                }}
              >
                {t("bracketFit")}
              </button>
              <button
                type="button"
                aria-label={t("zoomIn")}
                disabled={scale >= BRACKET_SCALE.max}
                onClick={() => setScale((now) => clampScale(now + BRACKET_SCALE.step))}
              >
                +
              </button>
              <button type="button" onClick={close}>
                {t("close")}
              </button>
            </div>
            <ul className="tournament-full__legend" aria-label={t("legend")}>
              <li>
                <span className="tournament-full__swatch is-confirmed" aria-hidden="true" />{" "}
                {t("legendWinner")}
              </li>
              <li>
                <span className="tournament-full__swatch is-open" aria-hidden="true" />{" "}
                {t("legendWaiting")}
              </li>
            </ul>
            <p className="muted">{t("bracketOpenMatch")}</p>
          </>
        ) : (
          <div className="tournaments-registration">
            <p>{t("bracketAccepted", { count: detail.acceptedTeams, total: detail.maxTeams })}</p>
            <p className="muted">{t("bracketLater")}</p>
          </div>
        )}
      </div>
    </div>
  );
}

/** One matchup as a node of the diagram. It opens the same fixture route as the round-by-round view. */
export function BracketNode({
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
  const t = useTeamsText();
  const kind = matchKind(match);
  const status = matchStatus(t, match, kind);
  const rows = (["home", "away"] as const).map((side) => {
    const entryId = side === "home" ? match.homeEntryId : match.awayEntryId;
    const entry = entryId ? entries.get(entryId) : undefined;
    const text = sideText(t, match, side, entries, totalRounds);
    const name = entry ? (entry.team?.name ?? t("unavailableTeam")) : null;
    const score =
      kind === "played"
        ? String(side === "home" ? match.homeScore : match.awayScore)
        : kind === "bye"
          ? ""
          : "–";
    const won = entryId !== null && match.winnerEntryId === entryId;
    return { side, entry, name, placeholder: text.placeholder, score, won };
  });
  const shootout = shootoutOf(t, match, entries);
  const title = matchTitle(t, match, totalRounds);
  const teams = rows.map((row) => row.name ?? row.placeholder).join(` ${t("versus")} `);
  const score = kind === "played" ? ` ${match.homeScore}-${match.awayScore}.` : "";
  const label = `${title}: ${teams}.${score} ${shootout ? `${shootout.statement}.` : `${status.label}.`}`;
  return (
    <Link
      to={`/tournaments/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(match.id)}`}
      state={{
        returnTo: `/tournaments/${encodeURIComponent(tournamentId)}/bracket`,
        returnState: { round },
      }}
      onClick={onOpen}
      className="tournament-node"
      style={{ ...style, width: CARD_WIDTH, height: CARD_HEIGHT }}
      aria-label={label}
      data-match-id={match.id}
    >
      <span className="tournament-node__title">{title}</span>
      <span className="tournament-node__status">
        {shootout ? `${status.label} · ${shootout.score}` : status.label}
      </span>
      {rows.map((row) => (
        <span
          key={row.side}
          className={row.won ? "tournament-node__side is-winner" : "tournament-node__side"}
        >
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
          {row.won ? (
            <span className="tournament-node__won" role="img" aria-label={t("winner")} />
          ) : null}
        </span>
      ))}
    </Link>
  );
}
