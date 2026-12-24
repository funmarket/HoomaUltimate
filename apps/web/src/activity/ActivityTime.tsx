const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto", style: "short" });

export function ActivityTime({ dateTime }: { readonly dateTime: string }) {
  const date = new Date(dateTime);
  if (Number.isNaN(date.getTime())) return null;
  const absolute = date.toLocaleString();
  const minutes = Math.trunc((date.getTime() - Date.now()) / 60_000);
  const hours = Math.trunc(minutes / 60);
  const days = Math.trunc(hours / 24);
  const text = days
    ? relative.format(days, "day")
    : hours
      ? relative.format(hours, "hour")
      : relative.format(minutes, "minute");
  return (
    <time dateTime={dateTime} title={absolute} aria-label={absolute}>
      {text}
    </time>
  );
}
