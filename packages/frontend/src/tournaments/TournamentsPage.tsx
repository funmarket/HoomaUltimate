import type { TournamentSummary } from "@hooma/contracts/tournaments";
import { lazyWithReload } from "@hooma/ui/lazy";
import { useEffect, useMemo, useRef, useState } from "react";
import { useHoomaFrontend } from "../context";
import { PlayFlowBoundary } from "../events/PlayFlowOpening";
import { useIdentityScope } from "../identity-scope";
import { useTeamsFailure, useTeamsText } from "../teams/use-teams-text";
import { createTournamentsApi } from "./api";
import { TournamentCard } from "./TournamentCard";
import "./tournaments.css";

const CreateTournamentFlow = lazyWithReload(() =>
  import("./CreateTournamentFlow").then((module) => ({ default: module.CreateTournamentFlow })),
);

type Filter = "OPEN" | "RUNNING" | "DONE";

const FILTERS = [
  { key: "OPEN", label: "statusOpen", status: "REGISTRATION_OPEN" },
  { key: "RUNNING", label: "statusRunning", status: "IN_PROGRESS" },
  { key: "DONE", label: "statusFinished", status: "COMPLETED" },
] as const satisfies ReadonlyArray<{
  key: Filter;
  label: string;
  status: TournamentSummary["status"];
}>;

interface Listing {
  /** The filter these items belong to, so a cursor is never replayed against another filter. */
  readonly status: TournamentSummary["status"];
  readonly items: TournamentSummary[];
  readonly nextCursor: string | null;
}

export function TournamentsPage() {
  const { transport, authenticationHref } = useHoomaFrontend();
  const t = useTeamsText();
  const failure = useTeamsFailure();
  const account = useIdentityScope();
  const tournaments = useMemo(() => createTournamentsApi(transport), [transport]);
  const [filter, setFilter] = useState<Filter>("RUNNING");
  const [listing, setListing] = useState<Listing | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  // A closed setup keeps its draft.
  const [setup, setSetup] = useState<"none" | "open" | "closed">("none");
  const signInHref = authenticationHref("/tournaments");
  const status = FILTERS.find((item) => item.key === filter)!.status;
  const page = useRef<AbortController | null>(null);

  // One live read per filter: switching filters cancels the previous read, so a slow response can never replace
  // the list the viewer is looking at.
  useEffect(() => {
    const controller = new AbortController();
    page.current = controller;
    setError("");
    // The previous list stays (inert and dimmed) until this filter's page arrives, so the document keeps its
    // height and the filter bar the viewer just tapped does not jump when a scrolled list would collapse.
    tournaments.list(status, undefined, controller.signal).then(
      (next) => {
        if (!controller.signal.aborted) setListing({ status, ...next });
      },
      (reason) => {
        if (controller.signal.aborted) return;
        setListing(null);
        setError(failure(reason, "tournamentsLoadFailed"));
      },
    );
    return () => controller.abort();
  }, [tournaments, status, failure]);

  async function loadMore() {
    const controller = page.current;
    if (!listing?.nextCursor || listing.status !== status || !controller || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await tournaments.list(status, listing.nextCursor, controller.signal);
      if (controller.signal.aborted) return;
      setListing((current) =>
        current
          ? {
              status: current.status,
              items: [
                ...current.items,
                ...next.items.filter(
                  (item) => !current.items.some((known) => known.id === item.id),
                ),
              ],
              nextCursor: next.nextCursor,
            }
          : { status, ...next },
      );
    } catch (reason) {
      if (!controller.signal.aborted) setError(failure(reason, "tournamentsMoreFailed"));
    } finally {
      setLoadingMore(false);
    }
  }

  const settled = listing?.status === status;
  const refreshing = listing !== null && !settled;

  return (
    <div className="page tournaments-page">
      <div className="hooma-lane--content tournaments-stack tournaments-intro">
        <header>
          <h1>{t("tournaments")}</h1>
          <p className="muted">{t("tournamentsIntro")}</p>
        </header>
        <button
          type="button"
          className="hooma-touch-action hooma-touch-action--metallic tournaments-intro__create"
          aria-haspopup="dialog"
          onClick={() => {
            // Ask for an account before the form is filled in, not after.
            if (account === null && signInHref) {
              window.location.href = signInHref;
              return;
            }
            setSetup("open");
          }}
        >
          + {t("tournamentCreate")}
        </button>
      </div>
      <div className="hooma-lane--content tournaments-stack">
        <div
          className="teams-tabs tournaments-status"
          role="group"
          aria-label={t("tournamentStatusFilter")}
        >
          {FILTERS.map((item) => (
            <button
              key={item.key}
              className={item.key === filter ? "teams-tab active" : "teams-tab"}
              type="button"
              aria-pressed={item.key === filter}
              onClick={() => setFilter(item.key)}
            >
              {t(item.label)}
            </button>
          ))}
        </div>
        {error ? (
          <div className="error-box" role="alert">
            {error}
          </div>
        ) : null}
        <ul
          className={
            refreshing ? "tournaments-list tournaments-list--refreshing" : "tournaments-list"
          }
          aria-busy={!settled && !error}
        >
          {!listing && !error ? <li className="tournaments-skeleton" aria-hidden="true" /> : null}
          {listing?.items.map((item) => (
            <li key={item.id}>
              <TournamentCard
                tournament={item}
                to={`/tournaments/${encodeURIComponent(item.id)}`}
              />
            </li>
          ))}
        </ul>
        {settled && listing.items.length === 0 && !error ? (
          <p className="muted">{t("tournamentsEmpty")}</p>
        ) : null}
        {settled && listing.nextCursor ? (
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            disabled={loadingMore}
            onClick={() => void loadMore()}
          >
            {t(loadingMore ? "loading" : "tournamentsMore")}
          </button>
        ) : null}
        {setup !== "none" ? (
          <PlayFlowBoundary open={setup === "open"} onExit={() => setSetup("closed")} overlay>
            <CreateTournamentFlow open={setup === "open"} onClose={() => setSetup("closed")} />
          </PlayFlowBoundary>
        ) : null}
      </div>
    </div>
  );
}
