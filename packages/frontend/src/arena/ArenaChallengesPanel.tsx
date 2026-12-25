import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Swords } from "lucide-react";
import type {
  ArenaChallenge,
  ArenaChallengeStatus,
  ArenaRivalrySummary,
} from "@hooma/contracts/arena";
import { arenaRules } from "@hooma/contracts/arena";
import { SportingChallengeCard } from "../gamers/GamerMatchCard";
import { useHoomaFrontend } from "../context";
import { createArenaChallengeApi } from "./arena-challenge-api";
import { ArenaChallengeList, useArenaForm } from "./ArenaChallengeList";
import { agreedText, challengeRule, resultText, scoreText, whenText } from "./arena-challenge-text";
import { sportLabel } from "../athletes/sports";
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

export function ArenaChallengesPanel({ userId }: { readonly userId: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createArenaChallengeApi(transport), [transport]);
  const [items, setItems] = useState<ArenaChallenge[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    new URLSearchParams(location.search).get("challenge"),
  );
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

  async function show(challenge: ArenaChallenge, success: string) {
    setError("");
    setNotice(success);
    selectChallenge(challenge);
    try {
      await reload(undefined, challenge);
    } catch (reason) {
      setError(protectedError(reason, "Unable to load private challenges"));
    }
  }
  const sent = (challenge: ArenaChallenge) =>
    void show(challenge, `Challenge sent to @${challenge.challenged.username}.`);
  const openWaiting = (challenge: ArenaChallenge) =>
    void show(challenge, "This challenge is still waiting.");
  const { begin, form } = useArenaForm(
    (challenge, start) =>
      start.kind === "RESULT"
        ? void show(challenge, "Result sent. The other athlete must confirm it.")
        : start.kind === "COUNTER"
          ? void show(challenge, `Suggestion sent to @${challenge.challenged.username}.`)
          : sent(challenge),
    openWaiting,
  );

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

  return (
    <div className="hooma-lane--content">
      {form}
      <section className="arena-challenges" aria-labelledby="arena-challenges-title">
        <h2 id="arena-challenges-title">My challenges</h2>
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
              const asked =
                challengeItem.visibility === "PUBLIC" &&
                challengeItem.status === "PENDING" &&
                !isViewerChallenger;
              const actions = (
                <div className="arena-challenge-actions">
                  {asked ? (
                    <p className="arena-challenge-ask">
                      {challengeItem.challenger.nickname || challengeItem.challenger.displayName}{" "}
                      wants everyone to see this one. You can keep it between you.
                    </p>
                  ) : null}
                  {challengeItem.status === "PENDING" &&
                  challengeItem.viewerRole === "CHALLENGED" ? (
                    <>
                      <button
                        type="button"
                        className="arena-action arena-action--accept"
                        disabled={busy || !challengeCanAct}
                        onClick={() =>
                          void perform(
                            () => api.accept(challengeItem.id, challengeItem.visibility),
                            "Challenge accepted.",
                          )
                        }
                      >
                        Accept
                      </button>
                      {challengeItem.visibility === "PUBLIC" ? (
                        <button
                          type="button"
                          className="arena-action arena-action--accept"
                          disabled={busy || !challengeCanAct}
                          onClick={() =>
                            void perform(
                              () => api.accept(challengeItem.id, "PRIVATE"),
                              "Challenge accepted. Only you two see it.",
                            )
                          }
                        >
                          Accept, only us
                        </button>
                      ) : null}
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
                      <button
                        type="button"
                        className="arena-action"
                        disabled={busy || !challengeCanAct}
                        onClick={() => begin({ kind: "COUNTER", challenge: challengeItem })}
                      >
                        Suggest another time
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
              const result = resultText(challengeItem);
              return (
                <div key={challengeItem.id} className="arena-challenge-entry">
                  <SportingChallengeCard
                    title={sportLabel(challengeItem.sport)}
                    sport={agreedText(challengeItem)}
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
                      <dl className="arena-rivalry-record">
                        <div>
                          <dt>Who wins</dt>
                          <dd>{challengeRule(challengeItem.ruleSet)}</dd>
                        </div>
                        <div>
                          <dt>When and where</dt>
                          <dd dir="auto">{whenText(challengeItem)}</dd>
                        </div>
                        <div>
                          <dt>Who can see it</dt>
                          <dd>
                            {challengeItem.visibility !== "PUBLIC"
                              ? "Only you two"
                              : challengeItem.status === "PENDING"
                                ? "Everyone, once accepted"
                                : "Everyone, without time and place"}
                          </dd>
                        </div>
                      </dl>
                      {challengeItem.visibility === "PUBLIC" ? (
                        <button
                          type="button"
                          className="arena-action"
                          disabled={busy}
                          onClick={() =>
                            void perform(
                              () => api.transition(challengeItem.id, "make-private"),
                              "Only you two see this challenge now.",
                            )
                          }
                        >
                          Keep it between us
                        </button>
                      ) : null}
                      {challengeCanAct && challengeItem.status === "ACCEPTED" ? (
                        <button
                          type="button"
                          className="arena-action arena-action--challenge"
                          onClick={() => begin({ kind: "RESULT", challenge: challengeItem })}
                        >
                          Enter the result
                        </button>
                      ) : null}
                      {challengeCanAct &&
                      challengeItem.status === "RESULT_PENDING" &&
                      latestProposal?.status === "PENDING_CONFIRMATION" &&
                      latestProposal.submittedByRole !== challengeItem.viewerRole ? (
                        <div>
                          <p>
                            The other athlete sent this result: {result}. Confirm it, or dispute it
                            if it is wrong.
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
                        <div>
                          <p>Waiting for the other athlete to confirm: {result}.</p>
                          <button
                            type="button"
                            className="arena-action"
                            onClick={() => begin({ kind: "RESULT", challenge: challengeItem })}
                          >
                            Correct the result
                          </button>
                        </div>
                      ) : null}
                      {!challengeCanAct &&
                      ["ACCEPTED", "RESULT_PENDING"].includes(challengeItem.status) ? (
                        <p role="status">
                          Paused until you both have this sport in your Arena sports again.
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
                                {arenaRules(challengeItem.ruleSet).measure === "WINNER" ||
                                rivalry.viewerBestScore === null ||
                                rivalry.opponentBestScore === null ? null : (
                                  <>
                                    <div>
                                      <dt>Your best</dt>
                                      <dd>
                                        {scoreText(
                                          challengeItem.ruleSet,
                                          rivalry.viewerBestScore,
                                          rivalry.opponentBestScore,
                                        )}
                                      </dd>
                                    </div>
                                    <div>
                                      <dt>Opponent best</dt>
                                      <dd>
                                        {scoreText(
                                          challengeItem.ruleSet,
                                          rivalry.opponentBestScore,
                                          rivalry.viewerBestScore,
                                        )}
                                      </dd>
                                    </div>
                                  </>
                                )}
                                <div>
                                  <dt>Your last result</dt>
                                  <dd>
                                    {scoreText(
                                      challengeItem.ruleSet,
                                      rivalry.latestViewerScore,
                                      rivalry.latestOpponentScore,
                                    )}{" "}
                                    · {new Date(rivalry.latestConfirmedAt).toLocaleDateString()}
                                  </dd>
                                </div>
                              </dl>
                              <p className="muted">
                                Only you two see this. It counts confirmed{" "}
                                {agreedText(challengeItem)} results.
                              </p>
                            </>
                          ) : null}
                          <button
                            type="button"
                            className="arena-action arena-action--rematch"
                            disabled={busy || !challengeCanAct || !opponent}
                            onClick={() =>
                              opponent &&
                              begin({
                                kind: "CHALLENGE",
                                ruleSet: challengeItem.ruleSet,
                                amount: challengeItem.amount,
                                username: opponent.username,
                              })
                            }
                          >
                            <Swords aria-hidden="true" size={16} /> Rematch
                          </button>
                          {!challengeCanAct ? (
                            <p className="muted">
                              You both need this sport in your Arena sports for a rematch.
                            </p>
                          ) : null}
                        </section>
                      ) : null}
                      {challengeItem.status === "PENDING" ? (
                        <p>Open until {new Date(challengeItem.expiresAt).toLocaleDateString()}</p>
                      ) : null}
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
      <ArenaChallengeList enabled={!loading} onSent={sent} onOpen={openWaiting} />
    </div>
  );
}
