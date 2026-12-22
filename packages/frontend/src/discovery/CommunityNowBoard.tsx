import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { PlayShareGroup } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useIdentityScope } from "../identity-scope";
import { CommunityNowCard, type CommunityNowCopy } from "./CommunityNowCard";
import { selectCommunityNowSlide, type CommunityNowSlide } from "./community-now-model";
import { useCommunityNowJoin } from "./useCommunityNowJoin";
import { useCommunityNowSources } from "./useCommunityNowSources";

type BoardProps = {
  readonly group: PlayShareGroup;
  readonly isMember: boolean;
  readonly onCalendarPromoted?: () => void;
};

function inlineDistance(rail: HTMLElement, slide: HTMLElement): number {
  const viewport = rail.getBoundingClientRect();
  const card = slide.getBoundingClientRect();
  const style = window.getComputedStyle(rail);
  const inset = Number.parseFloat(style.scrollPaddingInlineStart) || 0;
  // Client rects include CSS zoom, while scrollLeft and scroll padding use layout pixels.
  const scale = rail.offsetWidth ? viewport.width / rail.offsetWidth : 1;
  return style.direction === "rtl"
    ? (card.right - viewport.right) / scale + inset
    : (card.left - viewport.left) / scale - inset;
}

function alignSlide(rail: HTMLElement | null, slide: HTMLElement | undefined) {
  if (!rail || !slide) return;
  const offset = inlineDistance(rail, slide);
  if (Math.abs(offset) > 1) rail.scrollTo?.({ left: rail.scrollLeft + offset });
}

export function CommunityNowBoard(props: BoardProps) {
  const accountId = useIdentityScope();
  if (!accountId || !props.isMember) return null;
  const key = JSON.stringify([accountId, props.group.kind, props.group.targetId]);
  return <CommunityNowBoardContent key={key} {...props} />;
}

function CommunityNowBoardContent({ group, isMember, onCalendarPromoted }: BoardProps) {
  const { sources, enabled, slides, accessDenied, refresh, revalidatePlay } =
    useCommunityNowSources(group, isMember);
  const { joins, join, retry: retryPlay } = useCommunityNowJoin(revalidatePlay);
  const { language, t } = useHoomaTranslation();
  const copy = {
    shareLink: t("nowBoard.shareLink"),
    linkCopied: t("nowBoard.linkCopied"),
    copyError: t("nowBoard.copyError"),
    departure: t("nowBoard.departure"),
    pickupDestination: t("nowBoard.pickupDestination"),
    kindPlay: t("nowBoard.kindPlay"),
    kindPitch: t("nowBoard.kindPitch"),
    kindRide: t("nowBoard.kindRide"),
    kickoff: t("nowBoard.kickoff"),
    pitchSlot: t("nowBoard.pitchSlot"),
    join: t("nowBoard.join"),
    joinWaitlist: t("nowBoard.joinWaitlist"),
    joining: t("nowBoard.joining"),
    joined: t("nowBoard.joined"),
    waitlisted: t("nowBoard.waitlisted"),
    viewGame: t("nowBoard.viewGame"),
    viewPitch: t("nowBoard.viewPitch"),
    openRide: t("nowBoard.openRide"),
    uncapped: t("nowBoard.uncapped"),
    spots: t("nowBoard.spots"),
    full: t("nowBoard.full"),
    closed: t("nowBoard.closed"),
    error: t("nowBoard.error"),
    availability: t("nowBoard.availability"),
    waiting: t("nowBoard.waiting"),
    going: t("nowBoard.going"),
    maybe: t("nowBoard.maybe"),
    notGoing: t("nowBoard.notGoing"),
    answer: t("nowBoard.answer"),
    add: t("nowBoard.add"),
    calendar: t("nowBoard.calendar"),
    pitchError: t("nowBoard.pitchError"),
    sourcePlay: t("nowBoard.sourcePlay"),
    sourcePitch: t("nowBoard.sourcePitch"),
    sourceRide: t("nowBoard.sourceRide"),
    boardDenied: t("nowBoard.boardDenied"),
    boardLoading: t("nowBoard.boardLoading"),
    boardEmpty: t("nowBoard.boardEmpty"),
    boardFailed: t("nowBoard.boardFailed"),
    boardStale: t("nowBoard.boardStale"),
    boardRetry: t("nowBoard.boardRetry"),
    boardActivities: t("nowBoard.boardActivities"),
    boardPrevious: t("nowBoard.boardPrevious"),
    boardNext: t("nowBoard.boardNext"),
    boardVisible: t("nowBoard.boardVisible"),
  } satisfies CommunityNowCopy;
  const sourceLabels = {
    play: copy.sourcePlay,
    pitch: copy.sourcePitch,
    ride: copy.sourceRide,
  };
  const number = new Intl.NumberFormat(language === "ar" ? "ar-u-nu-arab" : language);
  const headingId = useId();
  const railId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const rail = useRef<HTMLOListElement>(null);
  const nodes = useRef(new Map<string, HTMLLIElement>());
  const previous = useRef<readonly CommunityNowSlide[]>([]);
  const lastFocused = useRef<HTMLElement | null>(null);
  const hasInteracted = useRef(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const selected = hasInteracted.current
    ? selectCommunityNowSlide(activeId, previous.current, slides)
    : (slides[0]?.id ?? null);
  const selectedIndex = slides.findIndex(({ id }) => id === selected);

  useLayoutEffect(() => {
    if (previous.current === slides) return;
    previous.current = slides;
    setActiveId(selected);
    if (selected) alignSlide(rail.current, nodes.current.get(selected));

    const focused = lastFocused.current;
    if (focused && document.activeElement === document.body) {
      const target = focused.isConnected ? focused : heading.current;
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

  const loading = enabled.some((source) => sources[source].status === "loading");
  const empty =
    slides.length === 0 && enabled.every((source) => sources[source].status === "ready");
  return (
    <section
      className="community-now"
      aria-labelledby={headingId}
      onFocusCapture={(event) => {
        if (event.target instanceof HTMLElement) lastFocused.current = event.target;
      }}
      onBlurCapture={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
          lastFocused.current = null;
      }}
    >
      <h2 id={headingId} ref={heading} tabIndex={-1}>
        HOOMA NOW
      </h2>
      {accessDenied ? (
        <p role="status">{copy.boardDenied}</p>
      ) : (
        <>
          {loading && slides.length === 0 ? <p role="status">{copy.boardLoading}</p> : null}
          {empty ? <p>{copy.boardEmpty}</p> : null}
          {enabled.map((source) => {
            const state = sources[source];
            if (state.status !== "failed" && !state.stale) return null;
            return (
              <div key={source} className="community-now__notice">
                <p role="status">
                  {copy.boardFailed.replace("{source}", sourceLabels[source])}
                  {state.stale ? ` ${copy.boardStale}` : ""}
                </p>
                <button
                  type="button"
                  className="hooma-touch-action"
                  disabled={state.status === "loading"}
                  onClick={() => void (source === "play" ? retryPlay() : refresh(source))}
                >
                  {copy.boardRetry.replace("{source}", sourceLabels[source])}
                </button>
              </div>
            );
          })}
          {slides.length ? (
            <>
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
                aria-label={copy.boardActivities}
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
                    <CommunityNowCard
                      slide={slide}
                      copy={copy}
                      athletesId={group.kind === "ATHLETES" ? group.targetId : null}
                      playStale={sources.play.stale}
                      playReady={sources.play.status === "ready" && !sources.play.stale}
                      playJoin={
                        slide.card.kind === "PLAY_MATCH" ? joins.get(slide.card.id) : undefined
                      }
                      onJoinPlay={join}
                      onPitchChanged={async () => {
                        await refresh("pitch");
                      }}
                      onCalendarPromoted={onCalendarPromoted}
                    />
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
                    {copy.boardPrevious}
                  </button>
                ) : null}
                <output dir="ltr" aria-label={copy.boardVisible} aria-live="polite">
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
                    {copy.boardNext}
                  </button>
                ) : null}
              </div>
            </>
          ) : null}
        </>
      )}
    </section>
  );
}
