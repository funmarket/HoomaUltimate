/** Calendar days as the viewer's own clock sees them. */
export function localDayKey(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The first instant of that day and of the next one. */
export function dayRange(key: string): { from: string; to: string } {
  const [year = 0, month = 1, day = 1] = key.split("-").map(Number);
  return {
    from: new Date(year, month - 1, day).toISOString(),
    to: new Date(year, month - 1, day + 1).toISOString(),
  };
}

export function whenLabel(
  iso: string,
  language: string | undefined,
  todayLabel: string,
  tomorrowLabel: string,
  nowMs = Date.now(),
): { day: string; time: string } {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat(language, {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);
  const time = new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit" }).format(
    date,
  );
  const tomorrow = new Date(nowMs);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const key = localDayKey(iso);
  const relative =
    key === localDayKey(new Date(nowMs).toISOString())
      ? todayLabel
      : key === localDayKey(tomorrow.toISOString())
        ? tomorrowLabel
        : "";
  return { day: relative ? `${relative} · ${day}` : day, time };
}
