import { lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { UserAvatar } from "@hooma/ui/media";
import type { MeResponse } from "@hooma/contracts";
import type { ArenaEnrollment } from "@hooma/contracts/arena";
import { useHoomaFrontend } from "../context";
import { PlayFlowBoundary } from "../events/PlayFlowOpening";
import "./athlete-card.css";
import { PlaySwitch } from "../events/PlaySwitch";
import { sportLabel } from "../athletes/sports";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import "../training/training-list.css";
import { createArenaEnrollmentApi } from "./arena-enrollment-api";

const ArenaSportsForm = lazy(() =>
  import("./ArenaSportsForm").then((module) => ({ default: module.ArenaSportsForm })),
);

export function ArenaEnrollmentPanel({
  presentation,
  onLoaded,
}: {
  readonly presentation: MeResponse["presentation"];
  readonly onLoaded?: (enrollment: ArenaEnrollment) => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const enrollmentApi = useMemo(() => createArenaEnrollmentApi(transport), [transport]);
  const [enrollment, setEnrollment] = useState<ArenaEnrollment | null>(null);
  const [editing, setEditing] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (enrollment) onLoaded?.(enrollment);
  }, [enrollment]);

  const requestScope = useRef(0);
  const writing = useRef(false);

  useLayoutEffect(() => {
    const abort = new AbortController();
    const scope = ++requestScope.current;
    const isCurrent = () => requestScope.current === scope;
    writing.current = false;
    setLoading(true);
    setSaving(false);
    setEnrollment(null);
    setError("");
    setNotice("");

    async function load() {
      try {
        const current = await enrollmentApi.mine(abort.signal);
        if (!isCurrent()) return;
        setEnrollment(current);
      } catch (reason) {
        if (isCurrent()) setError(protectedError(reason, "Unable to load your private enrollment"));
      } finally {
        if (isCurrent()) setLoading(false);
      }
    }

    void load();
    return () => {
      requestScope.current++;
      abort.abort();
    };
  }, [enrollmentApi, loadAttempt, protectedError]);

  async function show(shown: boolean) {
    if (writing.current) return;
    const scope = requestScope.current;
    writing.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved = await enrollmentApi.show(shown);
      if (requestScope.current === scope) setEnrollment(saved);
    } catch (reason) {
      if (requestScope.current === scope)
        setError(protectedError(reason, "Unable to save this choice"));
    } finally {
      if (requestScope.current === scope) {
        writing.current = false;
        setSaving(false);
      }
    }
  }

  async function withdraw() {
    if (loading || writing.current || !enrollment?.enrolled) return;
    if (!window.confirm("Leave Arena and clear your saved sports?")) return;
    const scope = requestScope.current;
    writing.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const withdrawn = await enrollmentApi.withdraw();
      if (requestScope.current !== scope) return;
      setEnrollment(withdrawn);
      setNotice("You left Arena. Your sports are cleared.");
    } catch (reason) {
      if (requestScope.current === scope) {
        setError(protectedError(reason, "Unable to withdraw your private enrollment"));
      }
    } finally {
      if (requestScope.current === scope) {
        writing.current = false;
        setSaving(false);
      }
    }
  }

  if (loading) return <p role="status">Loading your private enrollment…</p>;
  if (enrollment === null) {
    return (
      <div className="state-card">
        <p role="alert">{error}</p>
        <button
          className="button secondary"
          type="button"
          onClick={() => setLoadAttempt((attempt) => attempt + 1)}
        >
          Try again
        </button>
      </div>
    );
  }

  const close = () => setEditing(false);
  return (
    <section className="training-list" aria-labelledby="arena-enrollment-title">
      <div className="sporting-enrollment-identity">
        <div className="gamer-match-avatar" aria-hidden="true">
          <UserAvatar
            src={resolveCanonicalUserPhotoUrl(presentation.photoUrl, transport.baseUrl)}
            displayName={presentation.displayName}
          />
        </div>
        <div>
          <h2 id="arena-enrollment-title">{enrollment.nickname || presentation.displayName}</h2>
          <span className="muted">@{presentation.username}</span>
        </div>
      </div>
      <ul>
        <li>
          <button type="button" className="training-row" onClick={() => setEditing(true)}>
            <span>
              <strong>My sports</strong>
              <small>
                {enrollment.sports.length
                  ? enrollment.sports.map(sportLabel).join(", ")
                  : "Choose what you do, to challenge other athletes"}
              </small>
            </span>
            <span className="training-row__go">{enrollment.enrolled ? "Change" : "Choose"}</span>
          </button>
        </li>
        {enrollment.enrolled ? (
          <li className="arena-show-me">
            <PlaySwitch
              name="shown"
              label="Show me to athletes"
              help={
                enrollment.shown
                  ? "On. Everyone can see your name, photo, nickname and sports here."
                  : "Off. Only people who know your username can challenge you."
              }
              checked={enrollment.shown ?? false}
              disabled={saving}
              onChange={(shown) => void show(shown)}
            />
          </li>
        ) : null}
      </ul>
      {enrollment.enrolled ? (
        <div className="training-list__more">
          <button
            className="hooma-touch-action"
            type="button"
            disabled={saving}
            onClick={() => void withdraw()}
          >
            Leave Arena
          </button>
        </div>
      ) : null}
      {notice ? <p role="status">{notice}</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {editing
        ? createPortal(
            <PlayFlowBoundary onExit={close} overlay>
              <ArenaSportsForm
                enrollment={enrollment}
                onClose={close}
                onSaved={(saved) => {
                  close();
                  setError("");
                  setEnrollment(saved);
                  setNotice("Your sports are saved.");
                }}
              />
            </PlayFlowBoundary>,
            document.body,
          )
        : null}
    </section>
  );
}
