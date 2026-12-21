import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { MatchRefereeCandidate } from "@hooma/contracts/officiating";
import type { RefereeDirectoryPage } from "@hooma/contracts/profile";
import { AccountMenuWhistleIcon } from "@hooma/ui/shell";
import { useHoomaFrontend } from "../context";
import { createPlayApi } from "./play-api";
import { createProfileApi } from "../profile-api";

/** The menu path that is open. Only the open path's people or input are shown. */
export type PlayRefereePath = "HOOMA" | "CHOOSE" | "MANUAL";

/** The referee the organiser has picked. Yourself activates at once; anyone else receives an invitation. */
type RefereeSelection =
  { kind: "NONE" } | { kind: "SELF" } | { kind: "USER"; username: string; displayName: string };

const roleLabel = {
  COACH: "Coach",
  MANAGER: "Manager",
  PLAYER: "Player",
  ORGANIZER: "Organizer",
} as const;

export const unconfirmedRefereeMessage = (username: string) =>
  `Press Use this referee to add @${username}, or erase the name.`;

export function PlayCreateRefereeField({ busy, repeating }: { busy: boolean; repeating: boolean }) {
  const { transport } = useHoomaFrontend();
  const play = useMemo(() => createPlayApi(transport), [transport]);
  const profiles = useMemo(() => createProfileApi(transport), [transport]);
  const manualId = useId();
  const dropdown = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [path, setPath] = useState<PlayRefereePath>("CHOOSE");
  const [selection, setSelection] = useState<RefereeSelection>({ kind: "NONE" });
  const [typed, setTyped] = useState("");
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
    if (!open || path !== "CHOOSE") return;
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
  }, [open, path, play, candidateRetry]);

  // The opted-in referee directory, paged. Loaded only while the menu is open on the HOOMA Referee path.
  useEffect(() => {
    if (!open || path !== "HOOMA") return;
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
  }, [open, path, profiles, cursor, directoryRetry]);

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

  function close() {
    if (dropdown.current) dropdown.current.open = false;
    trigger.current?.focus();
  }

  function pick(next: RefereeSelection) {
    setSelection(next);
    setTyped("");
    close();
  }

  const summary =
    selection.kind === "SELF"
      ? "Yourself"
      : selection.kind === "USER"
        ? selection.displayName
        : "No referee";

  // A typed name is not a choice until it is confirmed. It is reported to the form so Publish can stop.
  const draft = typed.trim().replace(/^@+/, "");

  return (
    <>
      <details
        className="play-referee-select"
        ref={dropdown}
        onToggle={(event) => setOpen(event.currentTarget.open)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !event.currentTarget.open) return;
          event.preventDefault();
          event.stopPropagation();
          close();
        }}
      >
        <summary
          ref={trigger}
          className="play-referee-select__control"
          aria-disabled={busy || undefined}
          onClick={(event) => {
            if (busy) event.preventDefault();
          }}
        >
          <AccountMenuWhistleIcon />
          <span className="play-referee-select__label">
            Referee (optional) · <strong>{summary}</strong>
          </span>
          <svg className="play-referee-select__chevron" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        </summary>

        <div className="play-referee-select__menu">
          <div className="play-referee-select__paths" role="group" aria-label="Choose a referee">
            <button
              type="button"
              aria-pressed={path === "HOOMA"}
              disabled={busy}
              onClick={() => openPath("HOOMA")}
            >
              HOOMA Referee
            </button>
            <button
              type="button"
              aria-pressed={path === "CHOOSE"}
              disabled={busy}
              onClick={() => openPath("CHOOSE")}
            >
              Choose a user to be referee
            </button>
            <button
              type="button"
              aria-pressed={path === "MANUAL"}
              disabled={busy}
              onClick={() => openPath("MANUAL")}
            >
              Enter username
            </button>
          </div>

          {path === "CHOOSE" ? (
            <div className="play-referee-select__panel">
              {candidateStatus === "loading" ? <p role="status">Loading people you know…</p> : null}
              {candidateStatus === "error" ? (
                <button type="button" onClick={() => setCandidateRetry((value) => value + 1)}>
                  Retry people you know
                </button>
              ) : null}
              <ul className="play-referee-select__list" aria-label="People you know">
                <li>
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={selection.kind === "SELF"}
                    onClick={() => pick({ kind: "SELF" })}
                  >
                    <strong>Yourself</strong>
                    <small>Active immediately</small>
                  </button>
                </li>
                {candidates.map((candidate) => (
                  <li key={candidate.username}>
                    <button
                      type="button"
                      disabled={busy}
                      aria-pressed={
                        selection.kind === "USER" && selection.username === candidate.username
                      }
                      onClick={() =>
                        pick({
                          kind: "USER",
                          username: candidate.username,
                          displayName: candidate.displayName,
                        })
                      }
                    >
                      <strong>{candidate.displayName}</strong>
                      <small>
                        @{candidate.username} ·{" "}
                        {candidate.roles.map((role) => roleLabel[role]).join(", ")}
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
                <p role="status">Loading opted-in referees…</p>
              ) : null}
              {directoryStatus === "error" ? (
                <button type="button" onClick={() => setDirectoryRetry((value) => value + 1)}>
                  Retry referee directory
                </button>
              ) : null}
              {directoryStatus === "ready" && page.items.length === 0 ? (
                <p className="muted">No opted-in referees yet.</p>
              ) : null}
              <ul className="play-referee-select__list" aria-label="Opted-in HOOMA referees">
                {page.items.map((item) => (
                  <li key={item.username}>
                    <button
                      type="button"
                      disabled={busy}
                      aria-pressed={
                        selection.kind === "USER" && selection.username === item.username
                      }
                      onClick={() =>
                        pick({
                          kind: "USER",
                          username: item.username,
                          displayName: item.displayName,
                        })
                      }
                    >
                      <strong>{item.displayName}</strong>
                      <small>@{item.username}</small>
                    </button>
                  </li>
                ))}
              </ul>
              {page.nextCursor && directoryStatus === "ready" ? (
                <button type="button" onClick={() => setCursor(page.nextCursor ?? undefined)}>
                  More referees
                </button>
              ) : null}
            </div>
          ) : null}

          {path === "MANUAL" ? (
            <div className="play-referee-select__panel play-referee-select__manual">
              <label htmlFor={manualId}>HOOMA username</label>
              <input
                id={manualId}
                className="hooma-touch-input"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  // Enter selects the name; it must not submit the Create Game form.
                  event.preventDefault();
                  const name = typed.trim();
                  if (name) pick({ kind: "USER", username: name, displayName: `@${name}` });
                }}
                placeholder="@username"
                maxLength={65}
                autoComplete="off"
                disabled={busy}
              />
              <button
                type="button"
                disabled={busy || !typed.trim()}
                onClick={() => {
                  const name = typed.trim();
                  if (name) pick({ kind: "USER", username: name, displayName: `@${name}` });
                }}
              >
                Use this referee
              </button>
            </div>
          ) : null}

          <button
            type="button"
            className="play-referee-select__clear"
            disabled={busy || (selection.kind === "NONE" && !draft)}
            onClick={() => pick({ kind: "NONE" })}
          >
            No referee
          </button>
        </div>
      </details>
      {selection.kind === "SELF" ? <input type="hidden" name="refereeSelf" value="on" /> : null}
      {selection.kind === "USER" ? (
        <input type="hidden" name="refereeUsername" value={selection.username} />
      ) : null}
      {draft ? <input type="hidden" name="refereeDraft" value={draft} /> : null}
      {draft ? (
        <p className="play-referee-select__status" role="status">
          {unconfirmedRefereeMessage(draft)}
        </p>
      ) : selection.kind !== "NONE" ? (
        <p className="play-referee-select__status" role="status">
          {selection.kind === "SELF" ? "Active immediately" : "Invitation pending"}
          {repeating ? ". Only the first game in this series gets this invitation." : ""}
        </p>
      ) : null}
    </>
  );
}
