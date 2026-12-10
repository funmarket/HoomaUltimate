import assert from "node:assert/strict";
import test from "node:test";
import { canFindPlayersFromPitchBooking } from "../apps/api/src/modules/pitch/application/pitch-play-handoff.policy.js";

const future = new Date("2030-05-01T10:00:00.000Z");
const activePaid = {
  status: "ACTIVE" as const,
  startsAt: future,
  confirmedAt: new Date("2030-04-01T10:00:00.000Z"),
  quotedPriceMinor: 10000,
  paymentStatus: "PAID" as const,
};

test("only the customer of a future, active, owner-confirmed paid booking can find players", () => {
  assert.equal(canFindPlayersFromPitchBooking(activePaid, "CUSTOMER", new Date()), true);
  assert.equal(canFindPlayersFromPitchBooking(activePaid, "OWNER", new Date()), false);
});

test("free confirmed bookings allow the customer handoff but unpaid bookings do not", () => {
  assert.equal(
    canFindPlayersFromPitchBooking(
      { ...activePaid, quotedPriceMinor: 0, paymentStatus: "NOT_REQUIRED" },
      "CUSTOMER",
      new Date(),
    ),
    true,
  );
  assert.equal(
    canFindPlayersFromPitchBooking(
      { ...activePaid, paymentStatus: "UNPAID" },
      "CUSTOMER",
      new Date(),
    ),
    false,
  );
});

test("cancelled, completed, started, and inconsistent payment states never advertise the handoff", () => {
  assert.equal(
    canFindPlayersFromPitchBooking({ ...activePaid, status: "CANCELLED" }, "CUSTOMER", new Date()),
    false,
  );
  assert.equal(
    canFindPlayersFromPitchBooking({ ...activePaid, status: "COMPLETED" }, "CUSTOMER", new Date()),
    false,
  );
  assert.equal(
    canFindPlayersFromPitchBooking(
      { ...activePaid, startsAt: new Date("2020-01-01T00:00:00Z") },
      "CUSTOMER",
      new Date(),
    ),
    false,
  );
  assert.equal(
    canFindPlayersFromPitchBooking({ ...activePaid, quotedPriceMinor: 0 }, "CUSTOMER", new Date()),
    false,
  );
});

test("an unconfirmed reservation cannot open a game yet", () => {
  assert.equal(
    canFindPlayersFromPitchBooking({ ...activePaid, confirmedAt: null }, "CUSTOMER", new Date()),
    false,
  );
});
