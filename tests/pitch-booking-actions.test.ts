import assert from "node:assert/strict";
import test from "node:test";
import {
  createPitchBookingShareUrl,
  createPitchRebookSearchUrl,
} from "../packages/frontend/src/pitch/pitch-booking-actions.js";

test("rebook defaults use the old venue, field, local time and duration on a future date", () => {
  const url = new URL(
    createPitchRebookSearchUrl(
      {
        placeId: "place-1",
        resourceId: "field-1",
        startsAt: "2026-11-20T17:00:00.000Z",
        endsAt: "2026-11-20T18:30:00.000Z",
        timeZone: "Africa/Tunis",
      },
      new Date("2026-11-21T12:00:00.000Z"),
    ),
    "https://hooma.example",
  );

  assert.equal(url.pathname, "/pitch");
  assert.equal(url.searchParams.get("placeId"), "place-1");
  assert.equal(url.searchParams.get("rebookResourceId"), "field-1");
  assert.equal(url.searchParams.get("date"), "2026-11-27");
  assert.equal(url.searchParams.get("fromTime"), "18:00");
  assert.equal(url.searchParams.get("toTime"), "19:30");
});

test("rebook defaults preserve venue wall time across a daylight-saving transition", () => {
  const url = new URL(
    createPitchRebookSearchUrl(
      {
        placeId: "place-1",
        resourceId: "field-1",
        startsAt: "2026-10-18T00:30:00.000Z",
        endsAt: "2026-10-18T01:30:00.000Z",
        timeZone: "Europe/Paris",
      },
      new Date("2026-10-19T12:00:00.000Z"),
    ),
    "https://hooma.example",
  );

  assert.equal(url.searchParams.get("date"), "2026-10-25");
  assert.equal(url.searchParams.get("fromTime"), "02:30");
  assert.equal(url.searchParams.get("toTime"), "03:30");
});

test("shared bookings use only the canonical authorized detail route", () => {
  assert.equal(
    createPitchBookingShareUrl("booking/one", "https://hooma.example"),
    "https://hooma.example/pitch/bookings/booking%2Fone",
  );
});
