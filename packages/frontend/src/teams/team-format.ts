export function friendlyDate(value: string | null): string {
  if (!value) return "Scheduling TBA";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Scheduling TBA"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}
