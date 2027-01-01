function monthKey(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
import { useEffect, useId, useRef, useState } from "react";
import { useDismissibleLayer } from "../navigation/dismissible-layers";

import "./month-calendar-sheet.css";

/** Pick an upcoming local date using the same filtered calendar counts as the date strip. */
export function MonthCalendarSheet({
  today,
  selected,
  gameCount,
  onSelect,
  onClose,
  language,
  labels,
}: {
  today: string;
  selected: string | null;
  gameCount: (key: string) => number | null;
  onSelect: (key: string) => void;
  onClose: () => void;
  language: string;
  labels: { close: string; previous: string; next: string; dayCount: (count: number) => string };
}) {
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [month, setMonth] = useState(
    (selected && selected >= today ? selected : today).slice(0, 7),
  );
  const [year, monthNumber] = month.split("-").map(Number) as [number, number];
  const first = new Date(year, monthNumber - 1, 1);
  const offset = (first.getDay() + 6) % 7;
  const total = new Date(year, monthNumber, 0).getDate();
  const monthName = new Intl.DateTimeFormat(language, {
    month: "long",
    year: "numeric",
    numberingSystem: "latn",
  }).format(first);
  const weekday = new Intl.DateTimeFormat(language, { weekday: "short" });
  const dateLabel = new Intl.DateTimeFormat(language, {
    dateStyle: "full",
    numberingSystem: "latn",
  });
  const number = new Intl.NumberFormat(language, { numberingSystem: "latn" });
  useDismissibleLayer(onClose);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    node.showModal();
    return () => {
      node.close();
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  function moveMonth(amount: number) {
    setMonth(monthKey(new Date(year, monthNumber - 1 + amount, 1)).slice(0, 7));
  }

  return (
    <dialog
      ref={dialog}
      className="play-calendar-sheet"
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="play-calendar-sheet__content">
        <button
          type="button"
          className="play-calendar-sheet__close"
          aria-label={labels.close}
          onClick={onClose}
        >
          ×
        </button>
        <div className="play-calendar-sheet__navigation">
          <button
            type="button"
            aria-label={labels.previous}
            disabled={month <= today.slice(0, 7)}
            onClick={() => moveMonth(-1)}
          >
            ‹
          </button>
          <h2 id={heading} aria-live="polite">
            {monthName}
          </h2>
          <button type="button" aria-label={labels.next} onClick={() => moveMonth(1)}>
            ›
          </button>
        </div>
        <div className="play-calendar-sheet__grid" role="group" aria-label={monthName}>
          {Array.from({ length: 7 }, (_, i) => (
            <span key={`weekday-${i}`} className="play-calendar-sheet__weekday" aria-hidden="true">
              {weekday.format(new Date(2024, 0, 1 + i))}
            </span>
          ))}
          {Array.from({ length: offset }, (_, i) => (
            <span key={`blank-${i}`} aria-hidden="true" />
          ))}
          {Array.from({ length: total }, (_, i) => {
            const date = new Date(year, monthNumber - 1, i + 1);
            const key = monthKey(date);
            const games = gameCount(key);
            return (
              <button
                key={key}
                type="button"
                className="play-calendar-sheet__day"
                disabled={key < today}
                aria-current={key === today ? "date" : undefined}
                aria-pressed={key === selected}
                aria-label={
                  games
                    ? `${dateLabel.format(date)}, ${labels.dayCount(games)}`
                    : dateLabel.format(date)
                }
                onClick={() => onSelect(key)}
              >
                {number.format(i + 1)}
                {games ? (
                  <span className="play-finder__count" aria-hidden="true" dir="ltr">
                    {number.format(games)}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </dialog>
  );
}
