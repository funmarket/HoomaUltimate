/** Minute-of-day helpers shared by the Pitch weekly-hours and peak-rate editors. */
export function minuteLabel(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

export function minuteValue(value: string, allowEndOfDay: boolean): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour === 24 && minute === 0 && allowEndOfDay) return 1440;
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}
