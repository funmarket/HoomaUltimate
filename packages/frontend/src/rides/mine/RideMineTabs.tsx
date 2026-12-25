import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";

export interface RideMineTab<K extends string> {
  readonly key: K;
  readonly label: string;
}

/**
 * The one menu line of My Rides: it scrolls sideways on narrow phones and never wraps. Only the
 * selected section renders its records; the page keeps every loaded page, so switching reloads nothing.
 */
export function RideMineTabs<K extends string>({
  tabs,
  selected,
  onSelect,
}: {
  readonly tabs: readonly RideMineTab<K>[];
  readonly selected: K;
  readonly onSelect: (key: K) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ start: false, end: false });

  // Which sides still hide sections: drives the edge fade that signals "swipe for more".
  const measure = useCallback(() => {
    const node = list.current;
    if (!node) return;
    const start = node.scrollLeft > 4;
    const end = node.scrollLeft + node.clientWidth < node.scrollWidth - 4;
    setMore((current) =>
      current.start === start && current.end === end ? current : { start, end },
    );
  }, []);

  useEffect(() => {
    // The selected section is always brought fully into view, clear of the edge fade.
    list.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView?.({ block: "nearest", inline: "center" });
    measure();
  }, [measure, selected]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const index = tabs.findIndex((tab) => tab.key === selected);
    const next = tabs[(index + step + tabs.length) % tabs.length];
    if (!next) return;
    event.preventDefault();
    onSelect(next.key);
    list.current?.querySelector<HTMLElement>(`#ride-mine-tab-${next.key}`)?.focus();
  }

  return (
    <div
      className="ride-mine-tabs"
      role="tablist"
      aria-label="My Rides"
      ref={list}
      data-more-start={more.start}
      data-more-end={more.end}
      onScroll={measure}
      onKeyDown={onKeyDown}
    >
      {tabs.map((tab) => (
        <button
          key={tab.key}
          id={`ride-mine-tab-${tab.key}`}
          className="ride-mine-tab"
          type="button"
          role="tab"
          aria-selected={tab.key === selected}
          aria-controls="ride-mine-panel"
          tabIndex={tab.key === selected ? 0 : -1}
          onClick={() => onSelect(tab.key)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
