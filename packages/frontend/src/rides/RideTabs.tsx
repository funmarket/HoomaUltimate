import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";

export interface RideTab<K extends string> {
  readonly key: K;
  readonly label: string;
}

export const rideTabPanel = (id: string, selected: string) =>
  ({
    id: `${id}-panel`,
    role: "tabpanel",
    "aria-labelledby": `${id}-tab-${selected}`,
  }) as const;

/**
 * The one tab line of the Ride pages: it scrolls sideways on narrow phones and never wraps. Its panel
 * carries `rideTabPanel(id, selected)`.
 */
export function RideTabs<K extends string>({
  id,
  label,
  tabs,
  selected,
  onSelect,
}: {
  /** Unique on the page: the tabs and their panel are named after it. */
  readonly id: string;
  readonly label: string;
  readonly tabs: readonly RideTab<K>[];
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
    list.current?.querySelector<HTMLElement>(`#${id}-tab-${next.key}`)?.focus();
  }

  return (
    <div
      className="ride-tabs"
      role="tablist"
      aria-label={label}
      ref={list}
      data-more-start={more.start}
      data-more-end={more.end}
      onScroll={measure}
      onKeyDown={onKeyDown}
    >
      {tabs.map((tab) => (
        <button
          key={tab.key}
          id={`${id}-tab-${tab.key}`}
          className="ride-tab"
          type="button"
          role="tab"
          aria-selected={tab.key === selected}
          aria-controls={`${id}-panel`}
          tabIndex={tab.key === selected ? 0 : -1}
          onClick={() => onSelect(tab.key)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
