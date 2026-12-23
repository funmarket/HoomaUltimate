import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { selectNowSlide } from "./now-rail-selection";

function inlineDistance(rail: HTMLElement, slide: HTMLElement): number {
  const viewport = rail.getBoundingClientRect();
  const card = slide.getBoundingClientRect();
  // Client rects include CSS zoom, while scrollLeft uses layout pixels.
  const scale = rail.offsetWidth ? viewport.width / rail.offsetWidth : 1;
  return window.getComputedStyle(rail).direction === "rtl"
    ? (card.right - viewport.right) / scale
    : (card.left - viewport.left) / scale;
}

function alignSlide(rail: HTMLElement | null, slide: HTMLElement | undefined) {
  if (!rail || !slide) return;
  const offset = inlineDistance(rail, slide);
  if (Math.abs(offset) > 1) rail.scrollTo?.({ left: rail.scrollLeft + offset });
}

type Slide = { readonly id: string };

export function NowRail<S extends Slide>({
  slides,
  language,
  labels,
  fallbackFocus,
  renderSlide,
}: {
  readonly slides: readonly S[];
  readonly language: string;
  readonly labels: {
    readonly activities: string;
    readonly visible: string;
    readonly previous: string;
    readonly next: string;
  };
  readonly fallbackFocus: RefObject<HTMLElement | null>;
  readonly renderSlide: (slide: S, isActive: boolean) => ReactNode;
}) {
  const number = new Intl.NumberFormat(language === "ar" ? "ar-u-nu-latn" : language);
  const railId = useId();
  const rail = useRef<HTMLOListElement>(null);
  const nodes = useRef(new Map<string, HTMLLIElement>());
  const previous = useRef<readonly Slide[]>([]);
  const lastFocused = useRef<HTMLElement | null>(null);
  const hasInteracted = useRef(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const selected = hasInteracted.current
    ? selectNowSlide(activeId, previous.current, slides)
    : (slides[0]?.id ?? null);
  const selectedIndex = slides.findIndex(({ id }) => id === selected);

  useLayoutEffect(() => {
    if (previous.current === slides) return;
    previous.current = slides;
    setActiveId(selected);
    if (selected) alignSlide(rail.current, nodes.current.get(selected));

    const focused = lastFocused.current;
    if (focused && document.activeElement === document.body) {
      const target = focused.isConnected ? focused : fallbackFocus.current;
      target?.focus({ preventScroll: true });
      lastFocused.current = target;
    }
  }, [selected, slides]);

  useLayoutEffect(() => {
    const element = rail.current;
    const slide = selected ? nodes.current.get(selected) : undefined;
    if (!element || !slide) return;
    if (typeof ResizeObserver === "undefined") return;
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width === element.clientWidth) return;
      width = element.clientWidth;
      alignSlide(element, slide);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [selected]);

  useLayoutEffect(() => {
    const current = rail.current?.querySelector<HTMLLIElement>("[aria-current=true]");
    alignSlide(rail.current, current ?? undefined);
  }, [language]);

  function move(index: number) {
    const next = slides[index];
    if (!next) return;
    hasInteracted.current = true;
    setActiveId(next.id);
    alignSlide(rail.current, nodes.current.get(next.id));
  }

  function onRailKeyDown(event: KeyboardEvent<HTMLOListElement>) {
    if (event.target !== event.currentTarget || slides.length < 2) return;
    const forward =
      window.getComputedStyle(event.currentTarget).direction === "rtl" ? "ArrowLeft" : "ArrowRight";
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowRight":
        move(selectedIndex + (event.key === forward ? 1 : -1));
        break;
      case "Home":
        move(0);
        break;
      case "End":
        move(slides.length - 1);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  function onScroll() {
    if (!rail.current || !hasInteracted.current) return;
    let closest: string | null = null;
    let distance = Infinity;
    for (const [id, node] of nodes.current) {
      const offset = Math.abs(inlineDistance(rail.current, node));
      if (offset >= distance) continue;
      closest = id;
      distance = offset;
    }
    if (closest) setActiveId(closest);
  }

  if (!slides.length) return null;
  return (
    <div
      className="community-now__rail-frame"
      onFocusCapture={(event) => {
        if (event.target instanceof HTMLElement) lastFocused.current = event.target;
      }}
      onBlurCapture={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
          lastFocused.current = null;
      }}
    >
      <ol
        id={railId}
        className="community-now__rail"
        ref={rail}
        onScroll={onScroll}
        onPointerDown={() => {
          hasInteracted.current = true;
        }}
        onWheel={(event) => {
          if (event.deltaX || event.shiftKey) hasInteracted.current = true;
        }}
        onKeyDown={onRailKeyDown}
        tabIndex={slides.length > 1 ? 0 : undefined}
        aria-label={labels.activities}
      >
        {slides.map((slide, index) => (
          <li
            key={slide.id}
            className="community-now__slide"
            aria-current={slide.id === selected ? "true" : undefined}
            ref={(node) => {
              if (node) nodes.current.set(slide.id, node);
              else nodes.current.delete(slide.id);
            }}
            onFocusCapture={() => {
              hasInteracted.current = true;
              if (slide.id !== selected) move(index);
            }}
          >
            {renderSlide(slide, slide.id === selected)}
          </li>
        ))}
      </ol>
      <div className="community-now__navigation">
        {slides.length > 1 ? (
          <button
            type="button"
            className="hooma-touch-action"
            aria-controls={railId}
            aria-disabled={selectedIndex <= 0}
            onClick={() => move(selectedIndex - 1)}
          >
            {labels.previous}
          </button>
        ) : null}
        <output dir="ltr" aria-label={labels.visible} aria-live="polite">
          {number.format(selectedIndex + 1)} / {number.format(slides.length)}
        </output>
        {slides.length > 1 ? (
          <button
            type="button"
            className="hooma-touch-action"
            aria-controls={railId}
            aria-disabled={selectedIndex >= slides.length - 1}
            onClick={() => move(selectedIndex + 1)}
          >
            {labels.next}
          </button>
        ) : null}
      </div>
    </div>
  );
}
