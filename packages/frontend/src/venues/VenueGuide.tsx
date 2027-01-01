import {
  Children,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { ChevronLeft, ChevronRight, X, CircleHelp } from "lucide-react";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
import { useVenuesText } from "./use-venues-text";

export type VenueStepProps = {
  readonly id: string;
  readonly title: string;
  readonly children: ReactNode;
  readonly section?: string;
  readonly contextIcon?: ReactNode;
  readonly actionLabel?: string;
  readonly immediate?: boolean;
  readonly optional?: boolean;
  readonly answer?: string;
  readonly onSkip?: () => void;
  readonly onNext?: () => boolean;
};
export const VenueStep: (props: VenueStepProps) => null = () => null;

const INVALID_FIELDS = "input:invalid, select:invalid, textarea:invalid";

/** Full-screen question sheet, with the original Venues reference geometry.
 * Draft state is external; only the current question can be interacted with.
 */
export function VenueGuide({
  children,
  initialStep,
  requestedStep,
  errorStep,
  presentation,
  publish,
  onStepChange,
  onExit,
  alert,
  summary,
  reviewAnswers = false,
}: {
  readonly children: ReactNode;
  readonly initialStep?: string;
  readonly requestedStep?: string | undefined;
  readonly errorStep?: string | undefined;
  readonly presentation: { title: string; closeLabel: string; sections: readonly string[] };
  readonly publish: { label: string; pending: boolean; disabled?: boolean };
  readonly onStepChange?: (id: string) => void;
  readonly onExit: () => void;
  readonly alert?: ReactNode;
  readonly summary?: ReactNode;
  readonly reviewAnswers?: boolean;
}) {
  const { t } = useVenuesText();
  const steps = Children.toArray(children)
    .filter(isValidElement)
    .map((step) => (step as ReactElement<VenueStepProps>).props);
  const [current, setCurrent] = useState(initialStep ?? steps[0]!.id);
  const index = Math.max(
    0,
    steps.findIndex((step) => step.id === current),
  );
  const active = steps[index]!;
  const last = index === steps.length - 1;
  const [missing, setMissing] = useState(false);
  // Set while an answer is being corrected from Review; saving it returns there.
  const [revising, setRevising] = useState(false);
  const sheet = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const sectionIndex = presentation.sections.indexOf(active.section ?? "");
  const sectionSteps = steps.filter((step) => step.section === active.section);
  const sectionTotal = sectionSteps.length;
  const position = Math.min(
    sectionTotal,
    sectionSteps.findIndex((step) => step.id === active.id) + 1,
  );
  function go(id: string) {
    setCurrent(id);
    if (body.current) body.current.scrollTop = 0;
  }
  function revise(id: string) {
    setRevising(true);
    go(id);
  }
  function jump(id: string) {
    if (last) revise(id);
    else go(id);
  }
  /** Back to Review, or to the first question the correction left unanswered. */
  function finishRevision() {
    const unanswered = body.current
      ?.querySelector(INVALID_FIELDS)
      ?.closest<HTMLElement>("[data-question]")?.dataset.question;
    const review = steps.at(-1)!.id;
    if (!unanswered || unanswered === review) {
      setRevising(false);
      go(review);
    } else go(unanswered);
  }
  function advance() {
    if (revising) finishRevision();
    else go(steps[index + 1]!.id);
  }
  function back() {
    if (revising && !last) finishRevision();
    else if (index) go(steps[index - 1]!.id);
    else onExit();
  }
  function next() {
    if (!missing && !last && active.onNext?.() !== false) advance();
  }
  useDismissibleLayer(back);
  useLayoutEffect(() => {
    const node = sheet.current;
    node?.showModal();
    node
      ?.querySelector<HTMLElement>(".venue-guide__question:not([hidden]) h2")
      ?.focus({ preventScroll: true });
    return () => {
      node?.close();
    };
  }, []);
  useEffect(() => {
    const section = body.current?.querySelector<HTMLElement>('[data-question="' + active.id + '"]');
    if (!section) return;
    let mounted = true;
    const check = () =>
      queueMicrotask(() => {
        if (mounted) setMissing(section.querySelector(INVALID_FIELDS) !== null);
      });
    check();
    const observer = new MutationObserver(check);
    observer.observe(section, { subtree: true, attributes: true, childList: true });
    section.addEventListener("input", check);
    section.addEventListener("change", check);
    return () => {
      mounted = false;
      observer.disconnect();
      section.removeEventListener("input", check);
      section.removeEventListener("change", check);
    };
  }, [active.id]);
  useEffect(() => {
    onStepChange?.(active.id);
  }, [active.id]);
  useEffect(() => {
    if (requestedStep && steps.some((step) => step.id === requestedStep)) jump(requestedStep);
  }, [requestedStep]);
  useEffect(() => {
    if (errorStep && steps.some((step) => step.id === errorStep)) jump(errorStep);
  }, [errorStep]);
  return (
    <dialog
      ref={sheet}
      className="venue-guide"
      aria-label={presentation.title}
      onCancel={(event) => {
        event.preventDefault();
        back();
      }}
      onInvalidCapture={(event) => {
        const section = (event.target as HTMLElement).closest<HTMLElement>("[data-question]");
        if (section?.dataset.question) go(section.dataset.question);
      }}
      onKeyDown={(event) => {
        if (
          event.key === "Enter" &&
          !last &&
          !active.immediate &&
          event.target instanceof HTMLInputElement
        ) {
          event.preventDefault();
          next();
        }
      }}
    >
      <div className="venue-guide__sheet">
        <header className="venue-guide__head">
          {sectionIndex >= 0 ? (
            <button
              type="button"
              className="venue-guide__round"
              aria-label={t("back")}
              onClick={back}
            >
              <ChevronLeft size={22} />
            </button>
          ) : null}
          {sectionIndex >= 0 ? (
            <nav className="venue-guide__track" aria-label={presentation.title}>
              {presentation.sections.map((section, i) => (
                <button
                  type="button"
                  key={section}
                  aria-label={section}
                  aria-current={sectionIndex === i ? "step" : undefined}
                  disabled={i > sectionIndex || !steps.some((step) => step.section === section)}
                  onClick={() => {
                    const step = steps.find((row) => row.section === section);
                    if (step) go(step.id);
                  }}
                >
                  <span>
                    <i
                      style={{
                        inlineSize:
                          i < sectionIndex
                            ? "100%"
                            : i === sectionIndex
                              ? String((100 * position) / sectionTotal) + "%"
                              : "0%",
                      }}
                    />
                  </span>
                </button>
              ))}
            </nav>
          ) : (
            <strong>{presentation.title}</strong>
          )}
          <button
            type="button"
            className="venue-guide__round"
            aria-label={presentation.closeLabel}
            onClick={onExit}
          >
            <X size={20} />
          </button>
        </header>
        <div className="venue-guide__body" ref={body}>
          {steps.map((step) => (
            <section
              className="venue-guide__question"
              data-question={step.id}
              key={step.id}
              hidden={step.id !== active.id}
              aria-label={step.title}
            >
              <div className="venue-guide__top">
                {step.section ? (
                  <small>
                    {step.contextIcon ?? <CircleHelp size={19} />} {presentation.title} ·{" "}
                    {step.section} · {position} / {sectionTotal}
                  </small>
                ) : null}
                <h2 tabIndex={-1}>{step.title}</h2>
              </div>
              {step.children}
              {reviewAnswers && step.id === "review" ? (
                <div className="venue-guide__review">
                  {presentation.sections.map((section) => {
                    const rows = steps.filter(
                      (item) =>
                        item.section === section &&
                        item.answer !== undefined &&
                        item.id !== "review",
                    );
                    return rows.length ? (
                      <div key={section}>
                        <h3>{section}</h3>
                        {rows.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            className="venue-guide__review-line"
                            onClick={() => revise(item.id)}
                          >
                            <span>
                              <small>{item.title}</small>
                              {item.answer || "—"}
                            </span>
                            <ChevronRight size={18} />
                          </button>
                        ))}
                      </div>
                    ) : null;
                  })}
                </div>
              ) : null}
            </section>
          ))}
        </div>
        {!active.immediate ? (
          <footer className="venue-guide__foot">
            {alert ? (
              <p role="alert" className="venue-guide__error">
                {alert}
              </p>
            ) : null}
            {last ? summary : null}
            {last ? (
              <button
                key="submit"
                type="submit"
                className="venue-guide__action"
                disabled={missing || publish.pending || publish.disabled}
                aria-busy={publish.pending}
              >
                {publish.label}
              </button>
            ) : (
              <button
                key="next"
                type="button"
                className="venue-guide__action"
                disabled={missing}
                onClick={next}
              >
                {revising ? t("saveAnswer") : (active.actionLabel ?? t("next"))}
              </button>
            )}
            {active.optional ? (
              <button
                className="venue-guide__skip"
                type="button"
                onClick={() => {
                  active.onSkip?.();
                  advance();
                }}
              >
                {t("skip")}
              </button>
            ) : null}
          </footer>
        ) : null}
      </div>
    </dialog>
  );
}
