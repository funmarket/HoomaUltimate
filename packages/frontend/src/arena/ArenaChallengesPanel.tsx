import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ChevronDown, Swords } from "lucide-react";
import type {
  ArenaChallenge,
  ArenaChallengeStatus,
  ArenaRivalrySummary,
} from "@hooma/contracts/arena";
import { SportingChallengeCard } from "../gamers/GamerMatchCard";
import { useHoomaFrontend } from "../context";
import { createArenaChallengeApi } from "./arena-challenge-api";
import "./arena-challenges.css";

function statusLabel(status: ArenaChallengeStatus): string {
  return {
    PENDING: "Awaiting acceptance",
    ACCEPTED: "Accepted",
    DECLINED: "Declined",
    CANCELLED: "Cancelled",
    EXPIRED: "Expired",
    RESULT_PENDING: "Result needs confirmation",
    COMPLETED: "Confirmed result",
    DISPUTED: "Disputed · no winner recorded",
  }[status];
}

function resultLabel(challenge: ArenaChallenge) {
  const latest = challenge.resultProposals.at(-1);
  if (!latest) return undefined;
  const score = `${latest.challengerRepetitions} reps · ${latest.challengedRepetitions} reps · revision ${latest.revision}`;
  if (latest.status !== "CONFIRMED") return score;
  if (latest.challengerRepetitions === latest.challengedRepetitions) return `${score} · Draw`;
  return `${score} · ${latest.challengerRepetitions > latest.challengedRepetitions ? "Challenger" : "Challenged"} wins`;
}

export function ArenaChallengesPanel({ userId }: { readonly userId: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createArenaChallengeApi(transport), [transport]);
  const [items, setItems] = useState<ArenaChallenge[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    new URLSearchParams(location.search).get("challenge"),
  );
  const [scores, setScores] = useState({ challengerRepetitions: "", challengedRepetitions: "" });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rivalryRecord, setRivalryRecord] = useState<{
    challengeId: string;
    userId: string;
    summary: ArenaRivalrySummary;
  } | null>(null);
  const [rivalryError, setRivalryError] = useState("");
  const [rivalryLoading, setRivalryLoading] = useState(false);
  const requestScope = useRef(0);

  async function reload(signal?: AbortSignal, pin?: ArenaChallenge) {
    const page = await api.list(signal ?? new AbortController().signal);
    if (signal?.aborted) return;
    let refreshed = page.items;
    const retainedId = pin?.id ?? selectedId;
    if (retainedId && !refreshed.some((item) => item.id === retainedId)) {
      try {
        refreshed = [
          ...refreshed,
          pin ?? (await api.get(retainedId, signal ?? new AbortController().signal)),
        ];
      } catch {
        // The participant-only lookup may reject a stale/deleted challenge link.
      }
    }
    setItems(refreshed);
    setNextCursor(page.nextCursor);
  }

  useEffect(() => {
    const scope = ++requestScope.current;
    const abort = new AbortController();
    setLoading(true);
    setItems([]);
    setNextCursor(null);
    setError("");
    setNotice("");
    void api
      .list(abort.signal)
      .then(async (page) => {
        let items = page.items;
        const deepLinkedId = new URLSearchParams(window.location.search).get("challenge");
        if (deepLinkedId && !items.some((item) => item.id === deepLinkedId)) {
          try {
            const linked = await api.get(deepLinkedId, abort.signal);
            items = [...items, linked];
          } catch {
            // A stale or non-participant link is omitted from this participant-only history view.
          }
        }
        if (requestScope.current === scope) {
          setItems(items);
          setNextCursor(page.nextCursor);
        }
      })
      .catch((reason) => {
        if (requestScope.current === scope)
          setError(protectedError(reason, "Unable to load private challenges"));
      })
      .finally(() => {
        if (requestScope.current === scope) setLoading(false);
      });
    return () => {
      requestScope.current++;
      abort.abort();
    };
  }, [api, protectedError, userId]);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const viewer = selected?.viewerRole === "CHALLENGER" ? selected.challenger : selected?.challenged;
  const opponent =
    selected?.viewerRole === "CHALLENGER" ? selected.challenged : selected?.challenger;
  const latestProposal = selected?.resultProposals.at(-1) ?? null;
  const rivalry =
    selected &&
    rivalryRecord &&
    rivalryRecord.challengeId === selected.id &&
    rivalryRecord.userId === userId
      ? rivalryRecord.summary
      : null;

  useEffect(() => {
    if (!selected || selected.status !== "COMPLETED") {
      setRivalryRecord(null);
      setRivalryError("");
      setRivalryLoading(false);
      return;
    }
    const abort = new AbortController();
    setRivalryRecord(null);
    setRivalryError("");
    setRivalryLoading(true);
    void api
      .rivalry(selected.id, abort.signal)
      .then((summary) => {
        if (!abort.signal.aborted) {
          setRivalryRecord({ challengeId: selected.id, userId, summary });
        }
      })
      .catch((reason) => {
        if (!abort.signal.aborted) {
          setRivalryError(protectedError(reason, "Unable to load private rivalry records"));
        }
      })
      .finally(() => {
        if (!abort.signal.aborted) setRivalryLoading(false);
      });
    return () => abort.abort();
  }, [api, protectedError, selected?.id, selected?.status, userId]);

  function selectChallenge(challenge: ArenaChallenge | null) {
    setSelectedId(challenge?.id ?? null);
    const url = new URL(location.href);
    url.searchParams.set("section", "challengers");
    if (challenge) url.searchParams.set("challenge", challenge.id);
    else url.searchParams.delete("challenge");
    history.replaceState(history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }

  async function perform(operation: () => Promise<ArenaChallenge>, success: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await operation();
      await reload(undefined, updated);
      selectChallenge(updated);
      setNotice(success);
    } catch (reason) {
      setError(protectedError(reason, "Unable to update this challenge"));
    } finally {
      setBusy(false);
    }
  }

  async function challenge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = username.trim();
    if (!value || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await api.create({ username: value });
      await reload();
      setUsername("");
      selectChallenge(created);
      setNotice(`Challenge sent to @${created.challenged.username}.`);
    } catch (reason) {
      setError(protectedError(reason, "Unable to send challenge"));
    } finally {
      setBusy(false);
    }
  }

  async function loadMore() {
    if (!nextCursor || busy) return;
    setBusy(true);
    setError("");
    try {
      const page = await api.list(new AbortController().signal, nextCursor);
      setItems((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (reason) {
      setError(protectedError(reason, "Unable to load challenge history"));
    } finally {
      setBusy(false);
    }
  }

  async function rematch() {
    if (
      !selected ||
      !opponent ||
      busy ||
      !selected.challenger.enrolled ||
      !selected.challenged.enrolled
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const freshChallenge = await api.create({ username: opponent.username });
      await reload(undefined, freshChallenge);
      selectChallenge(freshChallenge);
      setNotice(`New challenge sent to @${opponent.username}.`);
    } catch (reason) {
      setError(protectedError(reason, "Unable to start a rematch"));
    } finally {
      setBusy(false);
    }
  }

  async function submitResult(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || busy) return;
    const challengerRepetitions = Number(scores.challengerRepetitions);
    const challengedRepetitions = Number(scores.challengedRepetitions);
    if (
      !Number.isSafeInteger(challengerRepetitions) ||
      challengerRepetitions < 0 ||
      !Number.isSafeInteger(challengedRepetitions) ||
      challengedRepetitions < 0
    ) {
      setError("Enter a non-negative whole-number score for each Gladiator.");
      return;
    }
    await perform(
      () => api.submitResult(selected.id, { challengerRepetitions, challengedRepetitions }),
      "Result proposal saved. The other Gladiator must confirm it.",
    );
  }

  return (
    <div className="hooma-lane--content">
      <section className="arena-challenges" aria-labelledby="arena-challenges-title">
        <header>
          <h2 id="arena-challenges-title">Challengers</h2>
          <p className="muted">
            Private challenges · Gym &amp; Fitness · push-ups in 60 seconds · higher count wins,
            ties draw.
          </p>
        </header>
        <form className="arena-challenge-create" onSubmit={challenge}>
          <label htmlFor="arena-opponent-username">
            Challenge an enrolled Gladiator by exact username
          </label>
          <div className="arena-challenge-create-row">
            <input
              id="arena-opponent-username"
              name="username"
              autoComplete="username"
              maxLength={32}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Username"
              required
            />
            <button
              type="submit"
              className="arena-action arena-action--challenge"
              disabled={busy || loading}
            >
              {busy ? "Sending…" : "Challenge"}
            </button>
          </div>
          <small>
            Both users must be enrolled in Gym &amp; Fitness. The opponent’s profile is shown only
            after a valid challenge.
          </small>
        </form>
        {error ? <p role="alert">{error}</p> : null}
        {notice ? <p role="status">{notice}</p> : null}
        {loading ? (
          <p role="status">Loading private challenges…</p>
        ) : items.length === 0 ? (
          <p className="arena-challenges-empty">No challenges yet.</p>
        ) : (
          <div className="arena-challenge-list">
            {items.map((challengeItem) => {
              const isViewerChallenger = challengeItem.viewerRole === "CHALLENGER";
              const challengeCanAct =
                challengeItem.challenger.enrolled && challengeItem.challenged.enrolled;
              const actions = (
                <div className="arena-challenge-actions">
                  {challengeItem.status === "PENDING" &&
                  challengeItem.viewerRole === "CHALLENGED" ? (
                    <>
                      <button
                        type="button"
                        className="arena-action arena-action--accept"
                        disabled={busy || !challengeCanAct}
                        onClick={() =>
                          void perform(
                            () => api.transition(challengeItem.id, "accept"),
                            "Challenge accepted.",
                          )
                        }
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        className="arena-action"
                        disabled={busy}
                        onClick={() =>
                          void perform(
                            () => api.transition(challengeItem.id, "decline"),
                            "Challenge declined.",
                          )
                        }
                      >
                        Decline
                      </button>
                    </>
                  ) : null}
                  {challengeItem.status === "PENDING" && isViewerChallenger ? (
                    <button
                      type="button"
                      className="arena-action"
                      disabled={busy}
                      onClick={() =>
                        void perform(
                          () => api.transition(challengeItem.id, "cancel"),
                          "Challenge cancelled.",
                        )
                      }
                    >
                      Cancel
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="arena-action arena-action--disclosure"
                    aria-expanded={selectedId === challengeItem.id}
                    onClick={() =>
                      selectChallenge(selectedId === challengeItem.id ? null : challengeItem)
                    }
                  >
                    {selectedId === challengeItem.id ? "Hide details" : "Details"}
                    <ChevronDown aria-hidden="true" size={16} />
                  </button>
                </div>
              );
              const result = resultLabel(challengeItem);
              return (
                <div key={challengeItem.id} className="arena-challenge-entry">
                  <SportingChallengeCard
                    title="HOOMA Arena challenge"
                    sport="Gym & Fitness · Push-ups · 60 seconds"
                    status={statusLabel(challengeItem.status)}
                    challenger={{
                      ...challengeItem.challenger,
                      username: challengeItem.challenger.username,
                    }}
                    challenged={{
                      ...challengeItem.challenged,
                      username: challengeItem.challenged.username,
                    }}
                    {...(result ? { result } : {})}
                    actions={actions}
                  />
                  {selectedId === challengeItem.id ? (
                    <div className="arena-challenge-detail">
                      {challengeCanAct && challengeItem.status === "ACCEPTED" ? (
                        <form onSubmit={submitResult}>
                          <p>Record both counts from the agreed 60-second challenge.</p>
                          <label>
                            Challenger repetitions{" "}
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={scores.challengerRepetitions}
                              onChange={(event) =>
                                setScores((current) => ({
                                  ...current,
                                  challengerRepetitions: event.target.value,
                                }))
                              }
                              required
                            />
                          </label>
                          <label>
                            Challenged repetitions{" "}
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={scores.challengedRepetitions}
                              onChange={(event) =>
                                setScores((current) => ({
                                  ...current,
                                  challengedRepetitions: event.target.value,
                                }))
                              }
                              required
                            />
                          </label>
                          <button
                            className="arena-action arena-action--challenge"
                            disabled={busy}
                            type="submit"
                          >
                            Submit result proposal
                          </button>
                        </form>
                      ) : null}
                      {challengeCanAct &&
                      challengeItem.status === "RESULT_PENDING" &&
                      latestProposal?.status === "PENDING_CONFIRMATION" &&
                      latestProposal.submittedByRole !== challengeItem.viewerRole ? (
                        <div>
                          <p>
                            Revision {latestProposal.revision}:{" "}
                            {latestProposal.challengerRepetitions}–
                            {latestProposal.challengedRepetitions} repetitions. Confirm this exact
                            result or dispute it.
                          </p>
                          <button
                            type="button"
                            className="arena-action arena-action--confirm"
                            disabled={busy}
                            onClick={() =>
                              void perform(
                                () =>
                                  api.respondToResult(challengeItem.id, {
                                    revision: latestProposal.revision,
                                    action: "CONFIRM",
                                  }),
                                "Result confirmed.",
                              )
                            }
                          >
                            Confirm result
                          </button>
                          <button
                            type="button"
                            className="arena-action arena-action--dispute"
                            disabled={busy}
                            onClick={() =>
                              void perform(
                                () =>
                                  api.respondToResult(challengeItem.id, {
                                    revision: latestProposal.revision,
                                    action: "DISPUTE",
                                  }),
                                "Dispute recorded. No winner is assigned.",
                              )
                            }
                          >
                            Dispute result
                          </button>
                        </div>
                      ) : null}
                      {challengeItem.status === "RESULT_PENDING" &&
                      latestProposal?.submittedByRole === challengeItem.viewerRole ? (
                        <form onSubmit={submitResult}>
                          <p>
                            Revision {latestProposal.revision} is awaiting the other Gladiator. You
                            may submit a corrected revision.
                          </p>
                          <label>
                            Challenger repetitions{" "}
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={scores.challengerRepetitions}
                              onChange={(event) =>
                                setScores((current) => ({
                                  ...current,
                                  challengerRepetitions: event.target.value,
                                }))
                              }
                              required
                            />
                          </label>
                          <label>
                            Challenged repetitions{" "}
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={scores.challengedRepetitions}
                              onChange={(event) =>
                                setScores((current) => ({
                                  ...current,
                                  challengedRepetitions: event.target.value,
                                }))
                              }
                              required
                            />
                          </label>
                          <button className="arena-action" disabled={busy} type="submit">
                            Revise proposal
                          </button>
                        </form>
                      ) : null}
                      {!challengeCanAct &&
                      ["ACCEPTED", "RESULT_PENDING"].includes(challengeItem.status) ? (
                        <p role="status">
                          Actions paused until both Gladiators are enrolled in this sport again.
                          Private history remains available.
                        </p>
                      ) : null}
                      {challengeItem.status === "DISPUTED" ? (
                        <p role="status">
                          This disagreement remains unresolved. No winner is recorded.
                        </p>
                      ) : null}
                      {challengeItem.status === "COMPLETED" ? (
                        <section className="arena-rivalry" aria-label="Private rivalry record">
                          <h3>Head-to-head</h3>
                          {rivalryLoading ? <p role="status">Loading confirmed record…</p> : null}
                          {rivalryError ? <p role="alert">{rivalryError}</p> : null}
                          {rivalry ? (
                            <>
                              <dl className="arena-rivalry-record">
                                <div>
                                  <dt>Meetings</dt>
                                  <dd>{rivalry.meetings}</dd>
                                </div>
                                <div>
                                  <dt>Record</dt>
                                  <dd>
                                    {rivalry.wins}W · {rivalry.draws}D · {rivalry.losses}L
                                  </dd>
                                </div>
                                <div>
                                  <dt>Your best</dt>
                                  <dd>{rivalry.viewerBestRepetitions} reps</dd>
                                </div>
                                <div>
                                  <dt>Opponent best</dt>
                                  <dd>{rivalry.opponentBestRepetitions} reps</dd>
                                </div>
                                <div>
                                  <dt>Last confirmed</dt>
                                  <dd>
                                    {rivalry.latestViewerRepetitions}–
                                    {rivalry.latestOpponentRepetitions} ·{" "}
                                    {new Date(rivalry.latestConfirmedAt).toLocaleDateString()}
                                  </dd>
                                </div>
                              </dl>
                              <p className="muted">
                                Private to the two participants. Confirmed Gym &amp; Fitness results
                                only.
                              </p>
                            </>
                          ) : null}
                          <button
                            type="button"
                            className="arena-action arena-action--rematch"
                            disabled={busy || !challengeCanAct}
                            onClick={() => void rematch()}
                          >
                            <Swords aria-hidden="true" size={16} /> Rematch
                          </button>
                          {!challengeCanAct ? (
                            <p className="muted">
                              Both users must be actively enrolled to start a rematch.
                            </p>
                          ) : null}
                        </section>
                      ) : null}
                      <p>Expires {new Date(challengeItem.expiresAt).toLocaleDateString()}</p>
                      {opponent ? (
                        <p>
                          Opponent: {opponent.nickname || opponent.displayName} · @
                          {opponent.username}
                        </p>
                      ) : null}
                      {viewer?.enrolled === false ? (
                        <p className="muted">
                          Your enrollment is inactive; challenge actions are paused.
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
        {!loading && nextCursor ? (
          <button
            type="button"
            className="arena-action"
            disabled={busy}
            onClick={() => void loadMore()}
          >
            {busy ? "Loading…" : "Load older challenges"}
          </button>
        ) : null}
      </section>
    </div>
  );
}
