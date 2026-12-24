import assert from "node:assert/strict";
import test from "node:test";
import {
  createPitchSharedBookingUrl,
  createPitchPlayContextUrl,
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

test("a shared booking link carries only the share token, never the booking id", () => {
  assert.equal(
    createPitchSharedBookingUrl("tok/en", "https://hooma.example"),
    "https://hooma.example/pitch/shared/tok%2Fen",
  );
});

test("Play handoff carries only the canonical venue, reserved interval, and venue timezone", () => {
  const url = new URL(
    createPitchPlayContextUrl({
      bookingId: "booking-1",
      placeId: "place-1",
      startsAt: "2030-03-04T09:00:00.000Z",
      endsAt: "2030-03-04T10:30:00.000Z",
      timeZone: "Africa/Tunis",
    }),
    "https://hooma.example",
  );

  assert.equal(url.pathname, "/events/new");
  assert.equal(url.searchParams.get("type"), "PLAY");
  assert.equal(url.searchParams.get("placeId"), "place-1");
  assert.equal(url.searchParams.get("startsAt"), "2030-03-04T09:00:00.000Z");
  assert.equal(url.searchParams.get("endsAt"), "2030-03-04T10:30:00.000Z");
  assert.equal(url.searchParams.get("timezone"), "Africa/Tunis");
  assert.equal(url.searchParams.get("bookingId"), "booking-1");
});
