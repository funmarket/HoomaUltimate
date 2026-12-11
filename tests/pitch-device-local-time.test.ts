import assert from "node:assert/strict";
import test from "node:test";
import {
  pitchBookingWhen,
  pitchReservationTimeLabel,
} from "../packages/frontend/src/pitch/pitch-booking-labels.ts";

const STARTS = "2030-03-04T09:00:00.000Z";
const ENDS = "2030-03-04T10:00:00.000Z";

function inDeviceZone<T>(zone: string, run: () => T): T {
  const previous = process.env.TZ;
  process.env.TZ = zone;
  try {
    return run();
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
}

test("a reservation is shown in the device zone and keeps the venue time when the zones differ", () => {
  const label = inDeviceZone("Pacific/Auckland", () =>
    pitchReservationTimeLabel(STARTS, ENDS, "Africa/Tunis"),
  );
  assert.match(label.device, /10:00\s?PM/); // 09:00Z is 22:00 at UTC+13
  assert.match(label.venue ?? "", /10:00\s?AM/); // 09:00Z is 10:00 in Tunis
});

test("no venue line is added when the device zone shows the same wall time", () => {
  const label = inDeviceZone("Africa/Tunis", () =>
    pitchReservationTimeLabel(STARTS, ENDS, "Africa/Tunis"),
  );
  assert.equal(label.venue, null);
  assert.equal(
    pitchReservationTimeLabel(STARTS, ENDS, null).venue,
    null,
    "an unknown venue zone adds nothing",
  );
});

test("the list label follows the device zone while the stored instant is untouched", () => {
  const booking = { startsAt: STARTS, place: { timeZone: "Africa/Tunis" } } as never;
  const auckland = inDeviceZone("Pacific/Auckland", () => pitchBookingWhen(booking));
  const tunis = inDeviceZone("Africa/Tunis", () => pitchBookingWhen(booking));
  assert.notEqual(auckland, tunis);
  assert.match(auckland, /10:00\s?PM/);
  assert.match(tunis, /10:00\s?AM/);
});
