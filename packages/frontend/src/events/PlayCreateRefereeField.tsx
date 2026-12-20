import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { MatchRefereeCandidate } from "@hooma/contracts/officiating";
import type { RefereeDirectoryPage } from "@hooma/contracts/profile";
import { createCommunitiesApi } from "../communities/api";
import { useHoomaFrontend } from "../context";
import { MatchRefereeCandidates } from "../officiating/MatchRefereeCandidates";
import { RefereeUserSearch } from "../officiating/RefereeUserSearch";
import { useEventApi } from "./useEventApi";
import { createProfileApi } from "../profile-api";

export function PlayCreateRefereeField({
  communityId,
  pitchBookingId,
  busy,
  repeating,
}: {
  communityId: string;
  pitchBookingId: string;
  busy: boolean;
  repeating: boolean;
}) {
  const { transport } = useHoomaFrontend();
  const eventApi = useEventApi();
  const search = useCallback(
    (query: string, signal: AbortSignal) =>
      eventApi.refereeCandidates(query, { communityId, pitchBookingId }, signal),
    [eventApi, communityId, pitchBookingId],
  );
  const profiles = useMemo(() => createProfileApi(transport), [transport]);
  const communities = useMemo(() => createCommunitiesApi(transport), [transport]);
  const directoryId = useId();
  const [open, setOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [candidates, setCandidates] = useState<MatchRefereeCandidate[]>([]);
  const [page, setPage] = useState<RefereeDirectoryPage>({ items: [], nextCursor: null });
  const [cursor, setCursor] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setStatus("loading");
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
        setStatus("ready");
      },
      () => {
        if (!controller.signal.aborted) setStatus("error");
      },
    );
    return () => controller.abort();
  }, [open, profiles, cursor, retry]);

  useEffect(() => {
    let active = true;
    setCandidates([]);
    if (open && communityId) {
      void communities.members(communityId).then(
        (members) => {
          if (!active) return;
          setCandidates(
            members.flatMap(({ role, presentation }) =>
              presentation && (role === "COACH" || role === "FOUNDER")
                ? [
                    {
                      username: presentation.username,
                      displayName: presentation.displayName,
                      roles: [role === "COACH" ? "COACH" : "MANAGER"],
                    },
                  ]
                : [],
            ),
          );
        },
        () => {
          /* The public directory and manual entry remain usable. */
        },
      );
    }
    return () => {
      active = false;
    };
  }, [open, communities, communityId]);

  return (
    <details
      className="play-create-referee"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Referee (optional){username.trim() ? ` · ${username.trim()}` : ""}</summary>
      <p className="muted">
        The referee gets a pending appointment and must accept before kickoff.
        {repeating ? " Only the first game in this series gets this invitation." : ""}
      </p>
      <MatchRefereeCandidates
        candidates={candidates}
        username={username}
        onChange={setUsername}
        disabled={busy}
      />
      {open && (communityId || pitchBookingId) ? (
        <RefereeUserSearch
          search={search}
          selectedUsername={username}
          onSelect={setUsername}
          disabled={busy}
        />
      ) : null}
      <label className="hooma-field">
        <span>Referee HOOMA username</span>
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
      {status === "loading" && open ? <p role="status">Loading opted-in referees…</p> : null}
      {status === "error" ? (
        <button type="button" onClick={() => setRetry((value) => value + 1)}>
          Retry referee directory
        </button>
      ) : page.nextCursor && status === "ready" ? (
        <button type="button" onClick={() => setCursor(page.nextCursor ?? undefined)}>
          More referees
        </button>
      ) : null}
    </details>
  );
}
