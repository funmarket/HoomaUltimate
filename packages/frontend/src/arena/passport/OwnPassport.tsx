import { lazy, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ArenaOwnPassport } from "@hooma/contracts/arena-passport";
import { sportLabel } from "../../athletes/sports";
import { useHoomaFrontend } from "../../context";
import { PlayFlowBoundary } from "../../events/PlayFlowOpening";
import { PlaySwitch } from "../../events/PlaySwitch";
import { createArenaEnrollmentApi } from "../arena-enrollment-api";
import { useArenaSports } from "../use-arena-sports";
import { createArenaPassportApi, pictureProblem } from "./arena-passport-api";
import type { PassportPart } from "./PassportForm";
import { PassportFrame, PassportMessage } from "./PassportFrame";
import { PassportParts } from "./PassportParts";

const PassportForm = lazy(() =>
  import("./PassportForm").then((module) => ({ default: module.PassportForm })),
);
const HighlightForm = lazy(() =>
  import("./HighlightForm").then((module) => ({ default: module.HighlightForm })),
);
const EVERY_PART: readonly PassportPart[] = ["profile", "performance", "about", "details"];

/** The athlete's own Passport: what others see, what they do not, and every way to change it. */
export function OwnPassport() {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createArenaPassportApi(transport), [transport]);
  const enrollmentApi = useMemo(() => createArenaEnrollmentApi(transport), [transport]);
  const [own, setOwn] = useState<ArenaOwnPassport | null>(null);
  const [editing, setEditing] = useState<readonly PassportPart[] | "highlight" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const file = useRef<HTMLInputElement>(null);
  const reload = () => setAttempt((value) => value + 1);
  // Sports decide what the Passport shows, so it is read again after they change.
  const { choose, form } = useArenaSports(own?.enrollment ?? null, reload);

  useEffect(() => {
    const abort = new AbortController();
    setError("");
    void api.mine(abort.signal).then(
      (found) => {
        if (!abort.signal.aborted) setOwn(found);
      },
      (reason) => {
        if (!abort.signal.aborted) setError(protectedError(reason, "Unable to load your Passport"));
      },
    );
    return () => abort.abort();
  }, [api, attempt, protectedError]);

  async function change(work: () => Promise<ArenaOwnPassport>, success: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setOwn(await work());
      setNotice(success);
    } catch (reason) {
      setError(protectedError(reason, "Unable to save this change"));
    } finally {
      setBusy(false);
    }
  }
  const again = () => api.mine(new AbortController().signal);

  if (!own)
    return error ? (
      <PassportMessage
        title="Something went wrong"
        text={error}
        action={{ label: "Try again", act: reload }}
      />
    ) : (
      <PassportMessage loading />
    );
  if (!own.enrollment.enrolled)
    return (
      <>
        {form}
        <PassportMessage
          title="Join Arena"
          text="Choose your sports to get your Athlete Passport. You decide who sees it."
          action={{ label: "Choose my sports", act: choose }}
        />
      </>
    );

  const { enrollment, passport, fields, ownPhoto } = own;
  const close = () => setEditing(null);
  const saved = (next: ArenaOwnPassport) => {
    close();
    setOwn(next);
    setError("");
    setNotice("Your Passport is saved.");
  };
  return (
    <>
      {form}
      {editing
        ? createPortal(
            <PlayFlowBoundary onExit={close} overlay>
              {editing === "highlight" ? (
                <HighlightForm api={api} onClose={close} onSaved={saved} />
              ) : (
                <PassportForm api={api} own={own} parts={editing} onClose={close} onSaved={saved} />
              )}
            </PlayFlowBoundary>,
            document.body,
          )
        : null}
      <PassportFrame
        passport={passport}
        share={enrollment.shown}
        photoControls={
          <div className="passport__photo-actions">
            <button type="button" disabled={busy} onClick={() => file.current?.click()}>
              {ownPhoto ? "Change photo" : "Add a sport photo"}
            </button>
            {ownPhoto ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void change(api.removePhoto, "Photo removed.")}
              >
                Remove photo
              </button>
            ) : null}
            <input
              ref={file}
              type="file"
              hidden
              aria-label="Passport photo"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const [picture] = event.target.files ?? [];
                event.target.value = "";
                if (!picture) return;
                const problem = pictureProblem(picture);
                if (problem) setError(problem);
                else void change(() => api.setPhoto(picture), "Your photo is saved.");
              }}
            />
          </div>
        }
        foot={
          <button
            type="button"
            className="passport-action passport-action--lead"
            onClick={() => setEditing(EVERY_PART)}
          >
            EDIT PASSPORT
          </button>
        }
      >
        {error ? (
          <p className="passport__hint" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="passport__hint" role="status">
            {notice}
          </p>
        ) : null}
        {enrollment.shown ? null : (
          <p className="passport__hint">
            <strong>Hidden.</strong> Only you see this page. Switch on “Show me to athletes” below
            to open it to everyone.
          </p>
        )}
        <PassportParts
          passport={passport}
          owner={{
            fields,
            busy,
            onEdit: (part) => setEditing([part]),
            onAddHighlight: () => setEditing("highlight"),
            onRemoveHighlight: (id) => {
              if (window.confirm("Remove this video from your Passport?"))
                void change(() => api.removeHighlight(id), "Video removed.");
            },
          }}
        />
        <section className="passport__card" aria-label="My Arena">
          <h2>My Arena</h2>
          <button type="button" className="passport__edit" onClick={choose}>
            Change my sports
          </button>
          <p className="passport__hint">{enrollment.sports.map(sportLabel).join(" · ")}</p>
          <PlaySwitch
            name="shown"
            label="Show me to athletes"
            help={
              enrollment.shown
                ? "On. Everyone can open this Passport and see your card."
                : "Off. Only people who know your username can challenge you."
            }
            checked={enrollment.shown}
            disabled={busy}
            onChange={(shown) =>
              void change(
                async () => {
                  await enrollmentApi.show(shown);
                  return again();
                },
                shown ? "Everyone can see you now." : "Only you see your Passport now.",
              )
            }
          />
          <button
            type="button"
            className="passport__add"
            disabled={busy}
            onClick={() => {
              if (window.confirm("Leave Arena and clear your saved sports?"))
                void change(async () => {
                  await enrollmentApi.withdraw();
                  return again();
                }, "You left Arena.");
            }}
          >
            Leave Arena
          </button>
        </section>
      </PassportFrame>
    </>
  );
}
