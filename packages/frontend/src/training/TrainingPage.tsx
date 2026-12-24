import type { TrainingSession, TrainingSet } from "@hooma/contracts/training";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import { keepArena } from "../offline/keep-arena";
import { ReadyTrainings, useTrainingFlow, useTrainingReady } from "./ReadyTrainings";
import { createTrainingApi } from "./training-api";
import { bestRuns } from "./run-session";
import { dropRoute, readRoutes } from "./run-store";
import { clockText } from "./run-text";
import { RunRoute } from "./RunRoute";
import { planLine, resultParts } from "./training-plans";
import { waitingKeys } from "./training-store";
import { useSendWaiting } from "./use-send-waiting";
import "./training-list.css";

/** The athlete's own page: start a training, saved trainings, and what was done. */
export function TrainingPage({
  userId,
  offlineOwnerId = null,
  accountLoading,
  accountError,
}: {
  readonly userId: string | null;
  /** Who may train here while HOOMA cannot be reached. */
  readonly offlineOwnerId?: string | null;
  readonly accountLoading: boolean;
  readonly accountError: string;
}) {
  const { authenticationHref } = useHoomaFrontend();
  const [changes, setChanges] = useState(0);
  const refresh = useCallback(() => setChanges((value) => value + 1), []);
  const owner = userId ?? offlineOwnerId;
  useEffect(keepArena, []);
  return (
    <div className="page gamers-page gamers-home-page">
      <div className="hooma-lane--media">
        <header className="gamers-hero panel">
          <h1>TRAINING</h1>
          <p>Only you can see it.</p>
        </header>
      </div>
      <div className="hooma-lane--content training-page">
        {accountError && !owner ? (
          <p role="alert">Unable to load your HOOMA account.</p>
        ) : (
          <ReadyTrainings
            userId={owner}
            signInHref={accountLoading ? null : authenticationHref("/gamers/training")}
            onSaved={refresh}
          />
        )}
        {userId ? (
          <MyTraining key={userId} userId={userId} changes={changes} />
        ) : owner ? (
          <p className="training-notice" role="status">
            No signal. You can still train; your trainings and history come back with it.
          </p>
        ) : null}
      </div>
    </div>
  );
}

const when = (session: TrainingSession) =>
  new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(session.startedAt));

function MyTraining({ userId, changes }: { readonly userId: string; readonly changes: number }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createTrainingApi(transport), [transport]);
  const [sets, setSets] = useState<readonly TrainingSet[] | null>(null);
  const [sessions, setSessions] = useState<readonly TrainingSession[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [waiting, setWaiting] = useState(0);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const again = useCallback(() => setReload((value) => value + 1), []);
  const send = useSendWaiting(userId, api);
  const { begin, flow } = useTrainingFlow(userId, again);
  useTrainingReady();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      const refused = await send();
      if (signal.aborted) return;
      setWaiting(waitingKeys(userId).length);
      try {
        const [mine, history] = await Promise.all([api.sets(signal), api.sessions(signal)]);
        if (signal.aborted) return;
        setSets(mine.items);
        setSessions(history.items);
        setCursor(history.nextCursor);
        setError(refused ?? "");
      } catch (reason) {
        if (!signal.aborted) setError(protectedError(reason, "Your training could not be loaded."));
      }
    })();
    window.addEventListener("online", again);
    return () => {
      controller.abort();
      window.removeEventListener("online", again);
    };
  }, [api, send, userId, changes, reload]);

  const routes = useMemo(
    () => new Map(readRoutes(userId).map((route) => [route.key, route])),
    [userId, sessions],
  );
  const best = useMemo(() => bestRuns(sessions ?? []), [sessions]);

  async function more() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api.sessions(new AbortController().signal, cursor);
      setSessions((current) => [...(current ?? []), ...page.items]);
      setCursor(page.nextCursor);
    } catch (reason) {
      setError(protectedError(reason, "Older training could not be loaded."));
    } finally {
      setLoadingMore(false);
    }
  }
  async function remove(kind: "set" | "session", id: string, startedAt?: string) {
    setError("");
    try {
      if (kind === "set") {
        await api.deleteSet(id);
        setSets((current) => current?.filter((item) => item.id !== id) ?? null);
      } else {
        await api.deleteSession(id);
        if (startedAt) dropRoute(userId, startedAt);
        setSessions((current) => current?.filter((item) => item.id !== id) ?? null);
      }
    } catch (reason) {
      setError(protectedError(reason, "It was not deleted. Try again."));
    }
  }

  return (
    <>
      {error ? (
        <div className="training-notice" role="alert">
          <p>{error}</p>
          <button type="button" className="hooma-touch-action" onClick={again}>
            Try again
          </button>
        </div>
      ) : null}
      {waiting ? (
        <p className="training-notice" role="status">
          Some training is saved only on this phone. It is sent when you are back online.
        </p>
      ) : null}
      {sets?.length ? (
        <section className="training-list" aria-labelledby="my-trainings">
          <h2 id="my-trainings">My trainings</h2>
          <ul>
            {sets.map((set) => (
              <li key={set.id}>
                <button
                  type="button"
                  className="training-row"
                  onClick={() => {
                    const { name, items, rounds, restSeconds } = set;
                    begin({ plan: { name, items, rounds, restSeconds } });
                  }}
                >
                  <span>
                    <strong>{set.name}</strong>
                    <small>{planLine(set)}</small>
                  </span>
                  <span className="training-row__go">Start</span>
                </button>
                <RowActions
                  name={set.name}
                  onChange={() => begin({ set })}
                  onDelete={() => remove("set", set.id)}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="training-list" aria-labelledby="training-history" aria-busy={!sessions}>
        <h2 id="training-history">History</h2>
        {sessions?.length === 0 ? (
          <p className="training-empty">Nothing yet. Start a training above and it appears here.</p>
        ) : null}
        {best ? (
          <p className="training-empty training-best">
            Best in this list: 1 km in <strong>{clockText(best.km)}</strong>
            {best.fiveKm ? (
              <>
                , 5 km in <strong>{clockText(best.fiveKm)}</strong>
              </>
            ) : null}
          </p>
        ) : null}
        <ul>
          {sessions?.map((session) => (
            <li key={session.id}>
              <div className="training-row">
                <span>
                  <strong>{session.name}</strong>
                  <small>
                    {resultParts(session)
                      .map(({ name, done }) => `${name} ${done}`)
                      .join(", ")}
                  </small>
                  <small>{when(session)}</small>
                </span>
              </div>
              {routes.has(session.startedAt) ? (
                <RunRoute route={routes.get(session.startedAt)!} name={session.name} />
              ) : null}
              <RowActions
                name={session.name}
                onDelete={() => remove("session", session.id, session.startedAt)}
              />
            </li>
          ))}
        </ul>
        {cursor ? (
          <button
            type="button"
            className="hooma-touch-action"
            disabled={loadingMore}
            onClick={() => void more()}
          >
            {loadingMore ? "Loading" : "Show older"}
          </button>
        ) : null}
      </section>
      {flow}
    </>
  );
}

/** Deleting asks once more in the same place. */
function RowActions({
  name,
  onChange,
  onDelete,
}: {
  readonly name: string;
  readonly onChange?: () => void;
  readonly onDelete: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <div className="training-row__actions">
      {asking ? (
        <>
          <button
            type="button"
            className="hooma-touch-action hooma-touch-action--danger"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void onDelete().finally(() => setBusy(false));
            }}
          >
            Delete for good
          </button>
          <button type="button" className="hooma-touch-action" onClick={() => setAsking(false)}>
            Keep
          </button>
        </>
      ) : (
        <>
          {onChange ? (
            <button
              type="button"
              className="hooma-touch-action"
              aria-label={`Change ${name}`}
              onClick={onChange}
            >
              Change
            </button>
          ) : null}
          <button
            type="button"
            className="hooma-touch-action"
            aria-label={`Delete ${name}`}
            onClick={() => setAsking(true)}
          >
            Delete
          </button>
        </>
      )}
    </div>
  );
}
