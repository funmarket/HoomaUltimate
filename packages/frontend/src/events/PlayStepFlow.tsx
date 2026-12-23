import { useHoomaTranslation } from "@hooma/ui";
import {
  Children,
  Fragment,
  isValidElement,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

type StepProps = {
  readonly id: string;
  /** The one question this screen asks. */
  readonly title: string;
  readonly children: ReactNode;
};

/** Describes one screen of the flow; PlayStepFlow renders it. */
export const PlayStep: (props: StepProps) => null = () => null;

const ADVANCE_DELAY_MS = 250;
const INVALID_FIELDS = "input:invalid, select:invalid, textarea:invalid";

/**
 * One question per screen with a single Next. Every step stays mounted, so the form still submits all
 * of it. A tap on a `data-advance` control moves on, and an invalid field brings its step into view.
 */
export function PlayStepFlow({
  children,
  errorStep,
  publish,
  onStepChange,
  onExit,
  summary,
  alert,
}: {
  readonly children: ReactNode;
  /** The step holding the current error, if any. */
  readonly errorStep?: string | undefined;
  readonly publish: ReactNode;
  readonly onStepChange?: (id: string) => void;
  /** Leaves the flow from the first screen. */
  readonly onExit?: () => void;
  /** Shown above the publish button on the last screen. */
  readonly summary?: ReactNode;
  /** A publish failure, kept in view beside the action. */
  readonly alert?: ReactNode;
}) {
  const { t } = useHoomaTranslation("play");
  const steps = Children.toArray(children)
    .filter(isValidElement)
    .map((child) => (child as ReactElement<StepProps>).props);
  const [current, setCurrent] = useState(steps[0]!.id);
  const [missing, setMissing] = useState(false);
  const index = Math.max(
    0,
    steps.findIndex(({ id }) => id === current),
  );
  const root = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const jumped = useRef(false);
  const last = index === steps.length - 1;

  function go(id: string) {
    clearTimeout(timer.current);
    setCurrent(id);
    const body = root.current?.querySelector(".play-steps__body");
    if (body) body.scrollTop = 0;
  }
  const next = () => go(steps[Math.min(index + 1, steps.length - 1)]!.id);

  // Next waits for the required fields of the screen in view, including ones filled from the map.
  useEffect(() => {
    const section = root.current?.querySelector<HTMLElement>(`[data-step="${current}"]`);
    if (!section) return;
    const check = () => setMissing(section.querySelector(INVALID_FIELDS) !== null);
    check();
    const observer = new section.ownerDocument.defaultView!.MutationObserver(check);
    observer.observe(section, { subtree: true, childList: true, attributes: true });
    section.addEventListener("input", check);
    section.addEventListener("change", check);
    return () => {
      observer.disconnect();
      section.removeEventListener("input", check);
      section.removeEventListener("change", check);
    };
  }, [current]);
  useEffect(() => onStepChange?.(current), [current]);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (errorStep) go(errorStep);
  }, [errorStep]);

  function onEnter(event: KeyboardEvent<HTMLDivElement>) {
    // Enter moves to the next step instead of publishing a half-reviewed game.
    if (event.key !== "Enter" || event.defaultPrevented || last) return;
    if (!(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    next();
  }

  return (
    <div
      ref={root}
      className="play-steps"
      onKeyDown={onEnter}
      onClick={(event) => {
        const target = event.target as HTMLElement;
        if (!target.closest("[data-advance]") || last) return;
        clearTimeout(timer.current);
        timer.current = setTimeout(next, ADVANCE_DELAY_MS);
      }}
      onInvalidCapture={(event) => {
        if (jumped.current) return;
        const step = (event.target as HTMLElement).closest<HTMLElement>("[data-step]");
        if (!step) return;
        // Shown before the browser focuses the field, so its own message can appear.
        jumped.current = true;
        flushSync(() => go(step.dataset.step!));
        setTimeout(() => (jumped.current = false));
      }}
    >
      <div className="play-steps__top">
        <button
          type="button"
          className="play-steps__back"
          aria-label={t("stepBack")}
          onClick={() => (index ? go(steps[index - 1]!.id) : onExit?.())}
        >
          <span aria-hidden="true">←</span>
        </button>
        <nav className="play-steps__progress">
          {steps.map((step, position) => (
            <button
              key={step.id}
              type="button"
              aria-label={step.title}
              aria-current={position === index ? "step" : undefined}
              data-done={position <= index}
              onClick={() => go(step.id)}
            />
          ))}
        </nav>
      </div>
      <div className="play-steps__body">
        {steps.map((step, position) => (
          <section
            key={step.id}
            className="play-step"
            data-step={step.id}
            aria-label={step.title}
            hidden={position !== index}
          >
            <h3>{step.title}</h3>
            {step.children}
          </section>
        ))}
      </div>
      <div className="play-create__publish">
        {alert}
        {last ? summary : null}
        {missing ? (
          <p className="play-steps__missing" role="status">
            {t("stepMissing")}
          </p>
        ) : null}
        {/* Distinct keys: reusing Next as the submit button would publish on the same tap. */}
        {last ? (
          <Fragment key="publish">{publish}</Fragment>
        ) : (
          <button
            key="next"
            type="button"
            className="play-steps__next"
            disabled={missing}
            onClick={next}
          >
            {t("stepNext")}
          </button>
        )}
      </div>
    </div>
  );
}
