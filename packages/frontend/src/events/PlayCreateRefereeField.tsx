import { useEffect, useId, useMemo, useState } from "react";
import type { MatchRefereeCandidate } from "@hooma/contracts/officiating";
import type { RefereeDirectoryPage } from "@hooma/contracts/profile";
import { useHoomaFrontend } from "../context";
import { createPlayApi } from "./play-api";
import { createProfileApi } from "../profile-api";

/**
 * The organiser's choice of referee. CHOOSE lists people the organiser knows (including Yourself), HOOMA lists the
 * opted-in referee directory, MANUAL takes a typed username. Yourself activates at once; anyone else receives a
 * pending invitation.
 */
export type PlayRefereeChoice = "NONE" | "CHOOSE" | "HOOMA" | "MANUAL";

const roleLabel = {
  COACH: "Coach",
  MANAGER: "Manager",
  PLAYER: "Player",
  ORGANIZER: "Organizer",
} as const;
const SELF_OPTION = "__self__";

export function PlayCreateRefereeField({ busy, repeating }: { busy: boolean; repeating: boolean }) {
  const { transport } = useHoomaFrontend();
  const play = useMemo(() => createPlayApi(transport), [transport]);
  const profiles = useMemo(() => createProfileApi(transport), [transport]);
  const directoryId = useId();
  const groupName = useId();
  const [choice, setChoice] = useState<PlayRefereeChoice>("NONE");
  const [username, setUsername] = useState("");
  const [pickedSelf, setPickedSelf] = useState(false);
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

  // People the organiser knows (Teams and recent Play games). Loaded only when the Choose path is open.
  useEffect(() => {
    if (choice !== "CHOOSE") return;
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
  }, [choice, play, candidateRetry]);

  // The opted-in HOOMA referee directory, paged. Loaded only when the HOOMA Referee path is open.
  useEffect(() => {
    if (choice !== "HOOMA") return;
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
  }, [choice, profiles, cursor, directoryRetry]);

  // Each path starts clean, so a name picked on one path cannot be sent by another.
  function choosePath(next: PlayRefereeChoice) {
    setChoice(next);
    setUsername("");
    setPickedSelf(false);
    if (next === "HOOMA") {
      // Re-entering HOOMA Referee starts the directory again from its first page.
      setCursor(undefined);
      setPage({ items: [], nextCursor: null });
    }
  }

  const chosenName = choice === "NONE" || pickedSelf ? "" : username.trim();
  const summary = pickedSelf ? " · Yourself" : chosenName ? ` · ${chosenName}` : "";

  return (
    <details className="play-create-referee">
      <summary>Referee (optional){summary}</summary>
      <p className="muted">
        A referee you appoint is invited and must accept before kickoff. Yourself is active at once.
        {repeating ? " Only the first game in this series gets this invitation." : ""}
      </p>
      <fieldset className="play-create-referee__choice" disabled={busy}>
        <legend>Who referees this game?</legend>
        <label>
          <input
            type="radio"
            name={groupName}
            checked={choice === "NONE"}
            onChange={() => choosePath("NONE")}
          />
          No referee
        </label>
        <label>
          <input
            type="radio"
            name={groupName}
            checked={choice === "CHOOSE"}
            onChange={() => choosePath("CHOOSE")}
          />
          Choose a user to be referee
        </label>
        <label>
          <input
            type="radio"
            name={groupName}
            checked={choice === "HOOMA"}
            onChange={() => choosePath("HOOMA")}
          />
          HOOMA Referee
        </label>
        <label>
          <input
            type="radio"
            name={groupName}
            checked={choice === "MANUAL"}
            onChange={() => choosePath("MANUAL")}
          />
          Enter username
        </label>
      </fieldset>

      {choice === "CHOOSE" ? (
        <>
          {candidateStatus === "loading" ? <p role="status">Loading people you know…</p> : null}
          {candidateStatus === "error" ? (
            <button type="button" onClick={() => setCandidateRetry((value) => value + 1)}>
              Retry people you know
            </button>
          ) : null}
          {candidateStatus === "ready" || candidateStatus === "error" ? (
            <label className="hooma-field">
              <span>Person you know</span>
              <select
                value={
                  pickedSelf
                    ? SELF_OPTION
                    : candidates.some((candidate) => candidate.username === username)
                      ? username
                      : ""
                }
                onChange={(event) => {
                  if (event.target.value === SELF_OPTION) {
                    setPickedSelf(true);
                    setUsername("");
                  } else {
                    setPickedSelf(false);
                    setUsername(event.target.value);
                  }
                }}
                disabled={busy}
              >
                <option value="">Choose a person</option>
                <option value={SELF_OPTION}>Yourself</option>
                {candidates.map((candidate) => (
                  <option key={candidate.username} value={candidate.username}>
                    {candidate.displayName} (@{candidate.username}) ·{" "}
                    {candidate.roles.map((role) => roleLabel[role]).join(", ")}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {pickedSelf ? <input type="hidden" name="refereeSelf" value="on" /> : null}
          {!pickedSelf && username ? (
            <input type="hidden" name="refereeUsername" value={username} />
          ) : null}
        </>
      ) : null}

      {choice === "HOOMA" ? (
        <>
          <label className="hooma-field">
            <span>HOOMA Referee username</span>
            <input
              name="refereeUsername"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              list={directoryId}
              placeholder="@username"
              maxLength={65}
              autoComplete="off"
              disabled={busy}
            />
          </label>
          <datalist id={directoryId}>
            {page.items.map((item) => (
              <option key={item.username} value={item.username}>
                {item.displayName}
              </option>
            ))}
          </datalist>
          {directoryStatus === "loading" ? <p role="status">Loading opted-in referees…</p> : null}
          {directoryStatus === "error" ? (
            <button type="button" onClick={() => setDirectoryRetry((value) => value + 1)}>
              Retry referee directory
            </button>
          ) : page.nextCursor && directoryStatus === "ready" ? (
            <button type="button" onClick={() => setCursor(page.nextCursor ?? undefined)}>
              More referees
            </button>
          ) : null}
        </>
      ) : null}

      {choice === "MANUAL" ? (
        <label className="hooma-field">
          <span>Referee HOOMA username</span>
          <input
            name="refereeUsername"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="@username"
            maxLength={65}
            autoComplete="off"
            disabled={busy}
          />
        </label>
      ) : null}
    </details>
  );
}
