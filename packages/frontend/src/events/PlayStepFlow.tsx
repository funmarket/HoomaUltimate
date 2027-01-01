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
import { X, ChevronLeft } from "lucide-react";
import { flushSync } from "react-dom";
import { HoomaBackButton } from "@hooma/ui/shell";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
import { useFlowScreen } from "./use-flow-screen";
import "./play-form.css";
import "./play-steps.css";

type StepProps = {
  readonly id: string;
  /** The one question this screen asks. */
  readonly title: string;
  readonly children: ReactNode;
  /** The whole screen can be left for later: its answers are cleared and the flow moves on. */
  readonly optional?: boolean;
  /** Optional section label for a domain-approved guided presentation. */
  readonly section?: string;
  readonly immediate?: boolean;
  /** The screen was left for later: drop whatever it was prefilled with. */
  readonly onSkip?: () => void;
};

/** Describes one screen of the flow; PlayStepFlow renders it. */
export const PlayStep: (props: StepProps) => null = () => null;

const INVALID_FIELDS = "input:invalid, select:invalid, textarea:invalid";

/**
 * One question per screen with a single Next. Every step stays mounted, so the form still submits all
 * of it. An invalid field brings its step into view.
 */
export function PlayStepFlow({
  children,
  errorStep,
  requestedStep,
  publish,
  onStepChange,
  onExit,
  summary,
  alert,
  overlay,
  initialStep,
  summaryOnEveryStep = false,
  presentation,
}: {
  readonly children: ReactNode;
  readonly presentation?: {
    readonly title: string;
    readonly closeLabel: string;
    readonly sections?: readonly string[];
  };
  /** The step holding the current error, if any. */
  readonly errorStep?: string | undefined;
  /** An explicit edit action from a review screen can open an existing step. */
  readonly requestedStep?: string | undefined;
  /** The submit button of the last screen. */
  readonly publish: {
    readonly label: string;
    readonly pending: boolean;
    readonly disabled?: boolean;
  };
  readonly onStepChange?: (id: string) => void;
  /** Leaves the flow from the first screen. */
  readonly onExit?: () => void;
  /** Shown above the publish button on the last screen. */
  readonly summary?: ReactNode;
  /** A publish failure, kept in view beside the action. */
  readonly alert?: ReactNode;
  /** Set when the flow covers another page: whether it is open, so Back also closes its first screen. */
  readonly overlay?: boolean;
  /** The screen to open on; the first one otherwise. */
  readonly initialStep?: string | undefined;
  /** Keeps the summary in view from the first screen, not only beside the publish button. */
  readonly summaryOnEveryStep?: boolean;
}) {
  const { t } = useHoomaTranslation("play");
  const steps = Children.toArray(children)
    .filter(isValidElement)
    .map((child) => (child as ReactElement<StepProps>).props);
  const [current, setCurrent] = useState(initialStep ?? steps[0]!.id);
  const [missing, setMissing] = useState(false);
  // How often each optional screen was skipped; a new count remounts it empty.
  const [skips, setSkips] = useState<Readonly<Record<string, number>>>({});
  const index = Math.max(
    0,
    steps.findIndex(({ id }) => id === current),
  );
  const root = useRef<HTMLDivElement>(null);
  const jumped = useRef(false);
  const last = index === steps.length - 1;
  const active = steps[index]!;
  const sections = presentation?.sections ?? [
    ...new Set(steps.flatMap(({ section }) => (section ? [section] : []))),
  ];
  const sectionIndex = sections.indexOf(active.section ?? "");
  const sectionSteps = steps.filter(({ section }) => section === active.section);
  const positionInSection = sectionSteps.findIndex(({ id }) => id === current) + 1;

  function go(id: string) {
    setCurrent(id);
    const body = root.current?.querySelector(".play-steps__body");
    if (body) body.scrollTop = 0;
  }
  const next = () => go(steps[Math.min(index + 1, steps.length - 1)]!.id);
  const previous = () => (index ? go(steps[index - 1]!.id) : onExit?.());
  // The full-screen wizard owns its internal steps. Host Back pops a step first.
  useDismissibleLayer(previous, overlay ?? index > 0);
  const sectioned = Boolean(presentation);
  useFlowScreen(overlay ?? true, sectioned);

  // Next waits for the required fields of the screen in view, including ones filled from the map.
  useEffect(() => {
    const section = root.current?.querySelector<HTMLElement>(`[data-step="${current}"]`);
    if (!section) return;
    const check = () => setMissing(section.querySelector(INVALID_FIELDS) !== null);
    let active = true;
    // Native events fire before React's delegated handler. Read the controlled value after that
    // handler has committed, not while React still holds the preceding value.
    const afterInput = sectioned
      ? () =>
          queueMicrotask(() => {
            if (active) check();
          })
      : check;
    check();
    const observer = new section.ownerDocument.defaultView!.MutationObserver(afterInput);
    observer.observe(section, { subtree: true, childList: true, attributes: true });
    section.addEventListener("input", afterInput);
    section.addEventListener("change", afterInput);
    return () => {
      active = false;
      observer.disconnect();
      section.removeEventListener("input", afterInput);
      section.removeEventListener("change", afterInput);
    };
  }, [current, sectioned]);
  useEffect(() => onStepChange?.(current), [current]);
  useEffect(() => {
    if (errorStep) go(errorStep);
  }, [errorStep]);
  useEffect(() => {
    if (requestedStep && steps.some(({ id }) => id === requestedStep)) go(requestedStep);
  }, [requestedStep]);

  function onEnter(event: KeyboardEvent<HTMLDivElement>) {
    // Enter moves to the next step instead of publishing a half-reviewed game.
    if (event.key !== "Enter" || event.defaultPrevented || last || active.immediate) return;
    if (!(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    if (!presentation || !missing) next();
  }

  return (
    <div
      ref={root}
      className={presentation ? "play-steps play-steps--sectioned" : "play-steps"}
      onKeyDown={onEnter}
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
      {presentation ? (
        <header className="play-steps__guided-header">
          {index > 0 || active.section ? (
            <button type="button" aria-label={t("stepBack")} onClick={previous}>
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
          ) : (
            <span />
          )}
          <div>
            {active.section ? (
              <nav className="play-steps__guided-track">
                {sections.map((section, i) => (
                  <button
                    type="button"
                    key={section}
                    aria-label={section}
                    aria-current={sectionIndex === i ? "step" : undefined}
                    disabled={i > sectionIndex || !steps.some((step) => step.section === section)}
                    onClick={() => {
                      const step = steps.find((item) => item.section === section);
                      if (step) go(step.id);
                    }}
                  >
                    <span
                      style={{
                        inlineSize:
                          i < sectionIndex
                            ? "100%"
                            : i === sectionIndex
                              ? `${(100 * positionInSection) / sectionSteps.length}%`
                              : "0%",
                      }}
                    />
                  </button>
                ))}
              </nav>
            ) : null}
            {!active.section ? <strong>{presentation.title}</strong> : null}
          </div>
          <button type="button" aria-label={presentation.closeLabel} onClick={onExit}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>
      ) : (
        <div className="play-steps__top">
          <HoomaBackButton label={t("stepBack")} onClick={previous} />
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
      )}
      <div className="play-steps__body">
        {steps.map((step, position) => (
          <section
            key={step.id}
            className="play-step"
            data-step={step.id}
            aria-label={step.title}
            hidden={position !== index}
          >
            {presentation && step.section ? (
              <small className="play-steps__section-caption">
                {presentation.title} · {step.section} ·{" "}
                {steps
                  .filter((item) => item.section === step.section)
                  .findIndex(({ id }) => id === step.id) + 1}{" "}
                / {steps.filter((item) => item.section === step.section).length}
              </small>
            ) : null}
            <h1>{step.title}</h1>
            <Fragment key={skips[step.id]}>{step.children}</Fragment>
          </section>
        ))}
      </div>
      {!active.immediate ? (
        <div className="play-steps__foot">
          {alert ? (
            <p role="alert" className="play-steps__notice error">
              {alert}
            </p>
          ) : null}
          {last || summaryOnEveryStep ? summary : null}
          {missing ? (
            <p className="play-steps__notice" role="status">
              {t("stepMissing")}
            </p>
          ) : null}
          {/* Distinct keys: reusing Next as the submit button would publish on the same tap. */}
          {last ? (
            <button
              key="publish"
              className="play-steps__action play-steps__publish"
              type="submit"
              disabled={publish.pending || publish.disabled}
              aria-busy={publish.pending}
            >
              {publish.label}
            </button>
          ) : (
            <button
              key="next"
              type="button"
              className="play-steps__action play-steps__next"
              disabled={missing}
              onClick={next}
            >
              {t("stepNext")}
            </button>
          )}
          {steps[index]!.optional ? (
            <button
              type="button"
              className="play-steps__skip"
              onClick={() => {
                steps[index]!.onSkip?.();
                setSkips((counts) => ({ ...counts, [current]: (counts[current] ?? 0) + 1 }));
                next();
              }}
            >
              {t("decideLater")}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
