import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  tournamentVenueSelectionSchema,
  type TournamentVenueSelection,
} from "@hooma/contracts/tournaments";
import { TournamentVenueField } from "./TournamentVenueField";
import { FOOTBALL_FORMATS, FOOTBALL_FORMAT_PLAYER_COUNTS } from "@hooma/contracts";
import type { TournamentCreate, TournamentSummary } from "@hooma/contracts/tournaments";
import { HoomaApiError } from "../http";
import { useHoomaFrontend } from "../context";
import { detectDeviceTimezone } from "../time/device-timezone";
import { createTournamentsApi } from "./api";
import { TournamentCard } from "./TournamentCard";
import "./tournaments.css";

type Filter = "OPEN" | "RUNNING" | "DONE";

const FILTERS: ReadonlyArray<{ key: Filter; label: string; status: TournamentSummary["status"] }> =
  [
    { key: "OPEN", label: "Open", status: "REGISTRATION_OPEN" },
    { key: "RUNNING", label: "In progress", status: "IN_PROGRESS" },
    { key: "DONE", label: "Finished", status: "COMPLETED" },
  ];

interface Listing {
  /** The filter these items belong to, so a cursor is never replayed against another filter. */
  readonly status: TournamentSummary["status"];
  readonly items: TournamentSummary[];
  readonly nextCursor: string | null;
}

export function TournamentsPage() {
  const { transport, protectedError, authenticationHref } = useHoomaFrontend();
  const navigate = useNavigate();
  const tournaments = useMemo(() => createTournamentsApi(transport), [transport]);
  const errorText = useRef(protectedError);
  errorText.current = protectedError;
  const [filter, setFilter] = useState<Filter>("OPEN");
  const [listing, setListing] = useState<Listing | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const setup = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [setupError, setSetupError] = useState("");
  const [setupNeedsSignIn, setSetupNeedsSignIn] = useState(false);
  const [name, setName] = useState("");
  const [venue, setVenue] = useState<TournamentVenueSelection | null>(null);
  const [description, setDescription] = useState("");
  const [format, setFormat] = useState<TournamentCreate["format"]>("FIVE_V_FIVE");
  const [competition, setCompetition] = useState<TournamentCreate["competition"]>("KNOCKOUT");
  const [extraTimeMode, setExtraTimeMode] = useState<"OFF" | "STANDARD" | "GOLDEN_GOAL">("OFF");
  const [substitutionLimit, setSubstitutionLimit] = useState("");
  const [extraTimeMinutes, setExtraTimeMinutes] = useState("15");
  const [maxTeams, setMaxTeams] = useState("8");
  // The initial League cap (owner-approved): a single round robin of at most 16 Teams.
  const maxTeamsCap = competition === "LEAGUE" ? 16 : 64;
  const signInHref = authenticationHref("/tournaments");
  const status = FILTERS.find((item) => item.key === filter)!.status;
  const page = useRef<AbortController | null>(null);
  // Set synchronously: two taps can land before React commits `saving`.
  const submitting = useRef(false);

  function read(reason: unknown, fallback: string) {
    setNeedsSignIn(reason instanceof HoomaApiError && reason.code === "AUTH_REQUIRED");
    setError(errorText.current(reason, fallback));
  }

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
        read(reason, "Tournaments could not be loaded");
      },
    );
    return () => controller.abort();
  }, [tournaments, status]);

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
      if (!controller.signal.aborted) read(reason, "More tournaments could not be loaded");
    } finally {
      setLoadingMore(false);
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    const selection = tournamentVenueSelectionSchema.nullable().safeParse(venue);
    if (!selection.success) return;
    // The creator's device zone is recorded automatically; no zone is ever asked for.
    const device = detectDeviceTimezone();
    if (device.kind === "unavailable") {
      setSetupError(
        "This device does not report a time zone, so the tournament cannot be created.",
      );
      return;
    }
    submitting.current = true;
    setSaving(true);
    setSetupError("");
    try {
      const trimmed = description.trim();
      const created = await tournaments.create({
        name: name.trim(),
        ...(selection.data && { venue: selection.data }),
        ...(trimmed ? { description: trimmed } : {}),
        format,
        competition,
        ...(competition === "KNOCKOUT" &&
          extraTimeMode !== "OFF" && {
            extraTime: {
              mode: extraTimeMode,
              halfDurationMinutes: Number(extraTimeMinutes),
              ...(substitutionLimit !== "" && { substitutionLimit: Number(substitutionLimit) }),
            },
          }),
        maxTeams: Number(maxTeams),
        timezone: device.timezone,
      });
      setup.current?.close();
      navigate(`/tournaments/${encodeURIComponent(created.id)}`);
    } catch (reason) {
      setSetupError(protectedError(reason, "The tournament could not be created"));
      setSetupNeedsSignIn(reason instanceof HoomaApiError && reason.code === "AUTH_REQUIRED");
      submitting.current = false;
      setSaving(false);
    }
  }

  const settled = listing?.status === status;
  const refreshing = listing !== null && !settled;

  return (
    <div className="page tournaments-page">
      <div className="hooma-lane--content tournaments-stack tournaments-intro">
        <header>
          <p className="tournaments-eyebrow">Football</p>
          <h1>Tournaments</h1>
          <p className="muted">Find a competition or run your own.</p>
        </header>
        <button
          type="button"
          className="hooma-outline-control hooma-outline-control--matchday tournaments-intro__create"
          aria-haspopup="dialog"
          onClick={() => {
            setSetupError("");
            setSetupNeedsSignIn(false);
            setup.current?.showModal();
          }}
        >
          + Create tournament
        </button>
      </div>
      <div className="hooma-lane--content tournaments-stack">
        <div className="teams-tabs tournaments-status" role="group" aria-label="Tournament status">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              className={item.key === filter ? "teams-tab active" : "teams-tab"}
              type="button"
              aria-pressed={item.key === filter}
              onClick={() => setFilter(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {error ? (
          <div className="error-box" role="alert">
            {error}{" "}
            {needsSignIn && signInHref ? (
              <a className="hooma-outline-control hooma-action" href={signInHref}>
                Sign in
              </a>
            ) : null}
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
          <p className="muted">No tournaments here yet.</p>
        ) : null}
        {settled && listing.nextCursor ? (
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            disabled={loadingMore}
            onClick={() => void loadMore()}
          >
            {loadingMore ? "Loading..." : "Show more"}
          </button>
        ) : null}
        <dialog
          ref={setup}
          className="tournament-flow-dialog"
          aria-labelledby="tournament-setup-title"
          onCancel={(event) => {
            if (submitting.current) event.preventDefault();
          }}
        >
          <div className="tournament-flow-dialog__header">
            <h2 id="tournament-setup-title">Tournament setup</h2>
            <button
              type="button"
              className="hooma-outline-control hooma-action"
              disabled={saving}
              onClick={() => setup.current?.close()}
            >
              Close
            </button>
          </div>
          {setupError ? (
            <p className="error-box" role="alert">
              {setupError}{" "}
              {setupNeedsSignIn && signInHref ? <a href={signInHref}>Sign in</a> : null}
            </p>
          ) : null}
          <form className="panel tournaments-form" onSubmit={create}>
            <label className="hooma-field">
              <span>Name</span>
              <input
                value={name}
                minLength={3}
                maxLength={100}
                required
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="hooma-field">
              <span>Description (optional)</span>
              <textarea
                value={description}
                maxLength={1000}
                rows={3}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label className="hooma-field">
              <span>Format</span>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as TournamentCreate["format"])}
              >
                {FOOTBALL_FORMATS.map((option) => (
                  <option key={option} value={option}>
                    {FOOTBALL_FORMAT_PLAYER_COUNTS[option]} a side
                  </option>
                ))}
              </select>
            </label>
            <label className="hooma-field">
              <span>Competition</span>
              <select
                value={competition}
                onChange={(e) => {
                  const next = e.target.value as TournamentCreate["competition"];
                  setCompetition(next);
                  // A league holds at most 16 Teams; keep the entered number inside the cap.
                  if (next === "LEAGUE" && Number(maxTeams) > 16) setMaxTeams("16");
                }}
              >
                <option value="KNOCKOUT">Knockout bracket</option>
                <option value="LEAGUE">League (round robin, up to 16 Teams)</option>
              </select>
            </label>
            {competition === "KNOCKOUT" ? (
              <label className="hooma-field">
                <span>Extra time</span>
                <select
                  value={extraTimeMode}
                  onChange={(event) => {
                    const mode = event.target.value;
                    if (mode === "OFF" || mode === "STANDARD" || mode === "GOLDEN_GOAL")
                      setExtraTimeMode(mode);
                  }}
                >
                  <option value="OFF">Disabled</option>
                  <option value="STANDARD">Two equal halves</option>
                  <option value="GOLDEN_GOAL">Golden goal (grassroots competition rule)</option>
                </select>
              </label>
            ) : null}
            {competition === "KNOCKOUT" && extraTimeMode !== "OFF" ? (
              <label className="hooma-field">
                <span>Minutes per extra-time half</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={15}
                  step={1}
                  required
                  value={extraTimeMinutes}
                  onChange={(event) => setExtraTimeMinutes(event.target.value)}
                />
              </label>
            ) : null}
            {competition === "KNOCKOUT" && extraTimeMode !== "OFF" ? (
              <label className="hooma-field">
                <span>Substitution limit per team (optional)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={substitutionLimit}
                  onChange={(event) => setSubstitutionLimit(event.target.value)}
                />
              </label>
            ) : null}
            <label className="hooma-field">
              <span>{`Teams (2-${maxTeamsCap})`}</span>
              <input
                type="number"
                inputMode="numeric"
                min={2}
                max={maxTeamsCap}
                step={1}
                value={maxTeams}
                required
                onChange={(e) => setMaxTeams(e.target.value)}
              />
            </label>
            <TournamentVenueField value={venue} onChange={setVenue} disabled={saving} />
            <button
              className="hooma-outline-control hooma-action hooma-outline-control--primary"
              type="submit"
              disabled={
                saving || !tournamentVenueSelectionSchema.nullable().safeParse(venue).success
              }
            >
              {saving ? "Creating..." : "Create tournament"}
            </button>
          </form>
        </dialog>
      </div>
    </div>
  );
}
