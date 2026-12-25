import type { ActiveRide } from "../useActiveRides";

const escapeText = (text: string) =>
  text.replace(/[\\;,]/g, (character) => `\\${character}`).replace(/\r?\n/g, "\\n");
const utcStamp = (time: number) =>
  new Date(time).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");

/** The Ride as a standard calendar entry, with the public pickup area only. */
export function rideCalendarEntry(ride: ActiveRide, now = Date.now()): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//HOOMA//Ride//EN",
    "BEGIN:VEVENT",
    `UID:ride-${ride.requestId}@hooma`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART:${utcStamp(Date.parse(ride.departureAt))}`,
    `SUMMARY:${escapeText(`Ride to ${ride.destination}`)}`,
    `LOCATION:${escapeText(ride.origin)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

/** Hands the entry to the phone's own calendar as a file; nothing is sent to another service. */
export function addRideToCalendar(ride: ActiveRide): void {
  const url = URL.createObjectURL(
    new Blob([rideCalendarEntry(ride)], { type: "text/calendar;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "hooma-ride.ics";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
