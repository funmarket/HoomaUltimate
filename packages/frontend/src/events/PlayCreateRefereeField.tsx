import "./play-form.css";
import { useEffect, useId, useMemo, useState } from "react";
import type { MatchRefereeCandidate } from "@hooma/contracts/officiating";
import type { RefereeDirectoryPage } from "@hooma/contracts/profile";
import { useHoomaFrontend } from "../context";
import { createPlayApi } from "./play-api";
import { createProfileApi } from "../profile-api";
import "./play-referee-select.css";

/** The path that is open. Only the open path's people or input are shown. */
export type PlayRefereePath = "HOOMA" | "CHOOSE" | "MANUAL";

/** The referee the organiser has picked. Yourself activates at once; anyone else receives an invitation. */
type RefereeSelection =
  | { kind: "NONE" }
  | { kind: "SELF" }
  | { kind: "USER"; username: string; displayName: string }
  | { kind: "TYPED"; text: string };

const roleLabel = {
  COACH: "Coach",
  MANAGER: "Manager",
  PLAYER: "Player",
  ORGANIZER: "Organizer",
} as const;

export function PlayCreateRefereeField({
  busy,
  repeating,
  error,
  onChoiceChange,
  active = true,
}: {
  busy: boolean;
  repeating: boolean;
  /** Why the chosen referee was refused. */
  error?: string;
  onChoiceChange?: () => void;
  /** Whether the choices are on screen; people are only loaded then. */
  active?: boolean;
}) {
  const { transport } = useHoomaFrontend();
  const play = useMemo(() => createPlayApi(transport), [transport]);
  const profiles = useMemo(() => createProfileApi(transport), [transport]);
  const manualId = useId();
  const [path, setPath] = useState<PlayRefereePath | null>(null);
  const [selection, setSelection] = useState<RefereeSelection>({ kind: "NONE" });
  const [candidates, setCandidates] = useState<MatchRefereeCandidate[]>([]);
  const [candidateStatus, setCandidateStatus] = useState<"idle" | "loading" | "ready" | "error">(
    "idle",
  );
  const [candidateRetry, setCandidateRetry] = useState(0);
  const [page, setPage] = useState<RefereeDirectoryPage>({ items: [], nextCursor: null });
  const [cursor, setCursor] = useState<string>();
  const [directoryRetry, setDirectoryRetry] = useState(0);
  const [directoryStatus, setDirectoryStatus] = useState<"idle" | "loading" | "ready" | "error">(
    "idle",
  );

  // People the organiser knows. Loaded only while the menu is open on the Choose path.
  useEffect(() => {
    if (!active || path !== "CHOOSE") return;
    const controller = new AbortController();
    setCandidateStatus("loading");
    void play.refereeCandidates(controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        setCandidates(result.items);
        setCandidateStatus("ready");
      },
      () => {
        if (!controller.signal.aborted) setCandidateStatus("error");
      },
    );
    return () => controller.abort();
  }, [active, path, play, candidateRetry]);

  // The opted-in referee directory, paged. Loaded only while the menu is open on the HOOMA Referee path.
  useEffect(() => {
    if (!active || path !== "HOOMA") return;
    const controller = new AbortController();
    setDirectoryStatus("loading");
    void profiles.refereeDirectory(cursor, controller.signal).then(
      (next) => {
        if (controller.signal.aborted) return;
        setPage((current) => ({
          ...next,
          items: cursor
            ? [
                ...new Map(
                  [...current.items, ...next.items].map((item) => [item.username, item]),
                ).values(),
              ]
            : next.items,
        }));
        setDirectoryStatus("ready");
      },
      () => {
        if (!controller.signal.aborted) setDirectoryStatus("error");
      },
    );
    return () => controller.abort();
  }, [active, path, profiles, cursor, directoryRetry]);

  // A refused handle is corrected in the input it was typed in.
  useEffect(() => {
    if (error && selection.kind === "TYPED") setPath("MANUAL");
  }, [error, selection.kind]);

  function choose(next: RefereeSelection) {
    setSelection(next);
    onChoiceChange?.();
  }

  function openPath(next: PlayRefereePath) {
    // Choosing the path that is already open keeps its loaded list; resetting it would empty the list with no refetch.
    if (next === path) return;
    setPath(next);
    if (next === "HOOMA") {
      // Entering HOOMA Referee starts the directory from its first page.
      setCursor(undefined);
      setPage({ items: [], nextCursor: null });
    }
  }

  /** No referee and Yourself need nothing else, so they close whatever panel is open. */
  function pickNow(next: RefereeSelection) {
    setPath(null);
    choose(next);
  }

  // The typed handle is the choice itself: it replaces any earlier one, and erasing it leaves no referee.
  const typed = selection.kind === "TYPED" ? selection.text : "";
  const handle = typed.trim();
  const errorByInput = Boolean(error) && path === "MANUAL";
  const segment = (label: string, pressed: boolean, onClick: () => void) => (
    <button
      type="button"
      className="play-option"
      aria-pressed={pressed}
      disabled={busy}
      onClick={onClick}
    >
      {label}
    </button>
  );

  return (
    <>
      <fieldset className="play-group play-referee-select">
        <legend>
          Referee <small>(Optional)</small>
        </legend>
        <div className="play-options play-options--joined play-referee-select__paths">
          {segment("None", path === null && selection.kind === "NONE", () =>
            pickNow({ kind: "NONE" }),
          )}
          {segment("HOOMA Referee", path === "HOOMA", () => openPath("HOOMA"))}
          {segment("Assign Yourself", path === null && selection.kind === "SELF", () =>
            pickNow({ kind: "SELF" }),
          )}
          {segment("Choose a user to be referee", path === "CHOOSE", () => openPath("CHOOSE"))}
          {segment("Enter username", path === "MANUAL", () => openPath("MANUAL"))}
        </div>

        {path === "CHOOSE" ? (
          <div className="play-referee-select__panel">
            {candidateStatus === "loading" ? (
              <p className="play-hint" role="status">
                Loading people you know…
              </p>
            ) : null}
            {candidateStatus === "error" ? (
              <button
                type="button"
                className="play-option"
                onClick={() => setCandidateRetry((value) => value + 1)}
              >
                Retry people you know
              </button>
            ) : null}
            <ul className="play-referee-select__list" aria-label="People you know">
              {candidates.map((candidate) => (
                <li key={candidate.username}>
                  <button
                    type="button"
                    className="play-option"
                    disabled={busy}
                    aria-pressed={
                      selection.kind === "USER" && selection.username === candidate.username
                    }
                    onClick={() =>
                      choose({
                        kind: "USER",
                        username: candidate.username,
                        displayName: candidate.displayName,
                      })
                    }
                  >
                    <span>{candidate.displayName}</span>
                    <small>
                      {[
                        `@${candidate.username}`,
                        candidate.roles.map((role) => roleLabel[role]).join(", "),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {path === "HOOMA" ? (
          <div className="play-referee-select__panel">
            {directoryStatus === "loading" ? (
              <p className="play-hint" role="status">
                Loading opted-in referees…
              </p>
            ) : null}
            {directoryStatus === "error" ? (
              <button
                type="button"
                className="play-option"
                onClick={() => setDirectoryRetry((value) => value + 1)}
              >
                Retry referee directory
              </button>
            ) : null}
            {directoryStatus === "ready" && page.items.length === 0 ? (
              <p className="play-hint">No opted-in referees yet.</p>
            ) : null}
            <ul className="play-referee-select__list" aria-label="Opted-in HOOMA referees">
              {page.items.map((item) => (
                <li key={item.username}>
                  <button
                    type="button"
                    className="play-option"
                    disabled={busy}
                    aria-pressed={selection.kind === "USER" && selection.username === item.username}
                    onClick={() =>
                      choose({
                        kind: "USER",
                        username: item.username,
                        displayName: item.displayName,
                      })
                    }
                  >
                    <span>{item.displayName}</span>
                    <small>@{item.username}</small>
                  </button>
                </li>
              ))}
            </ul>
            {page.nextCursor && directoryStatus === "ready" ? (
              <button
                type="button"
                className="play-option"
                onClick={() => setCursor(page.nextCursor ?? undefined)}
              >
                More referees
              </button>
            ) : null}
          </div>
        ) : null}

        {path === "MANUAL" ? (
          <div className="play-referee-select__panel play-referee-select__manual play-field">
            <label htmlFor={manualId}>HOOMA username</label>
            <input
              id={manualId}
              className="play-input"
              value={typed}
              onChange={(event) => {
                const text = event.target.value;
                choose(text.trim() ? { kind: "TYPED", text } : { kind: "NONE" });
              }}
              onKeyDown={(event) => {
                // Only Publish submits the Create Game form.
                if (event.key === "Enter") event.preventDefault();
              }}
              placeholder="@username"
              maxLength={65}
              autoComplete="off"
              aria-invalid={errorByInput || undefined}
              disabled={busy}
            />
            {errorByInput ? (
              <p className="error" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        ) : null}
      </fieldset>
      {selection.kind === "SELF" ? <input type="hidden" name="refereeSelf" value="on" /> : null}
      {selection.kind === "USER" ? (
        <input type="hidden" name="refereeUsername" value={selection.username} />
      ) : null}
      {selection.kind === "TYPED" ? (
        <input type="hidden" name="refereeUsername" value={handle} />
      ) : null}
      {error && !errorByInput ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : !error && selection.kind !== "NONE" ? (
        <p className="play-hint" role="status">
          {selection.kind === "USER" ? `${selection.displayName} · ` : ""}
          {selection.kind === "SELF" ? "Active immediately" : "Invitation pending"}
          {repeating ? ". Only the first game in this series gets this invitation." : ""}
        </p>
      ) : null}
    </>
  );
}
