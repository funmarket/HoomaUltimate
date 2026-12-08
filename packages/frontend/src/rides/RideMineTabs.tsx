import { useEffect, useRef, type KeyboardEvent } from "react";

export interface RideMineTab<K extends string> {
  readonly key: K;
  readonly label: string;
  /** Loaded records in this category; `more` is true while another page can still be read. */
  readonly count: number;
  readonly more: boolean;
}

/** A partially loaded collection is never shown as a complete total. */
export function rideMineCountLabel(count: number, more: boolean): string {
  return more ? `${count}+` : String(count);
}

/**
 * One horizontal, scrollable category line for My Rides history. Only the selected category renders
 * its records; the page keeps every collection's loaded pages, so switching reloads nothing.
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

  useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [selected]);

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
      aria-label="Ride history"
      ref={list}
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
          <span>{tab.label}</span>
          <small>{rideMineCountLabel(tab.count, tab.more)}</small>
        </button>
      ))}
    </div>
  );
}
