import assert from "node:assert/strict";
import test from "node:test";
import { pitchBookingInteractionContext } from "../packages/frontend/src/pitch/pitch-booking-interaction.js";

test("Pitch interaction context includes rebooking and browser booking intent", () => {
  const base = new URLSearchParams("date=2030-06-12");
  const context = () => pitchBookingInteractionContext(base, true, "date=2030-06-12");
  const initial = context();

  base.set("rebookResourceId", "field-1");
  assert.notEqual(context(), initial);
  const rebooking = context();

  base.set("bookResource", "field-1");
  assert.notEqual(context(), rebooking);
  const selectedBooking = context();

  base.set("bookStartsAt", "2030-06-12T18:00:00.000Z");
  assert.notEqual(context(), selectedBooking);
  const selectedStart = context();

  base.set("bookPaymentMethod", "PAY_BY_PHONE");
  assert.notEqual(context(), selectedStart);
});
