import assert from "node:assert/strict";
import { test } from "node:test";
import {
  VENUE_ACTIVITY_CATALOG,
  allowedVenueSafetyFlags,
  venueGuestAnswerSnapshot,
  venueGuestProfileCoverage,
  venueGuestQuestions,
  type VenueGuestValues,
} from "../packages/contracts/src/venues.js";

function listing(activityId: string, attributes: Record<string, string | boolean | string[]> = {}) {
  const activity = VENUE_ACTIVITY_CATALOG.find(({ id }) => id === activityId);
  assert.ok(activity);
  return { activityId, kind: activity.kind, attributes, extras: [] };
}

test("every standalone activity has its approved sport-specific guest profile; gym programs do not masquerade as listings", () => {
  const covered = venueGuestProfileCoverage();
  assert.equal(covered.length, 290);
  assert.deepEqual(
    new Set(covered),
    new Set(
      VENUE_ACTIVITY_CATALOG.filter(({ gymProgramOnly }) => !gymProgramOnly).map(({ id }) => id),
    ),
  );
});

test("Padel asks a real format question only when the venue supports different formats", () => {
  const venue = listing("rental-padel");
  const questions = venueGuestQuestions(venue, []).session;
  assert.deepEqual(
    questions.map(({ options }) => options),
    [["Singles", "Doubles", "Practice"]],
  );
  assert.equal(
    venueGuestQuestions(listing("rental-padel", { "singles-or-doubles": "Singles" }), []).session
      .length,
    0,
  );
  const id = questions[0]!.id;
  assert.equal(venueGuestAnswerSnapshot(venue, [], {}), null);
  assert.equal(venueGuestAnswerSnapshot(venue, [], { [id]: "Football" }), null);
  assert.equal(venueGuestAnswerSnapshot(venue, [], { [id]: "Doubles", unrelated: "unsafe" }), null);
  assert.deepEqual(venueGuestAnswerSnapshot(venue, [], { [id]: "Doubles" })?.[0], {
    id,
    label: "What are you playing?",
    kind: "choice",
    value: "Doubles",
  });
});

test("Pétanque uses the venue's selected play formats and only offered coaching", () => {
  const activity = VENUE_ACTIVITY_CATALOG.find(({ id }) => id === "rental-petanque-boules")!;
  const formats = activity.fields.find(({ label }) => label === "Play formats")!;
  const coaching = activity.fields.find(({ label }) => label === "Coaching available")!;
  const venue = listing(activity.id, { [formats.id]: ["Doubles", "Triples"], [coaching.id]: true });
  assert.deepEqual(
    venueGuestQuestions(venue, []).session.map(({ options }) => options),
    [
      ["Doubles", "Triples"],
      ["Self-service", "Request coaching"],
    ],
  );
});

test("equipment answers are private booking facts only when sizing is requested; unrelated fit data is rejected", () => {
  const venue = listing("rental-bowling");
  const withGear = {
    ...venue,
    safety: { flags: ["gear"] as const, minimumAge: 18, instructions: "Follow venue instructions" },
  };
  assert.ok(allowedVenueSafetyFlags(withGear).includes("gear"));
  const questions = venueGuestQuestions(withGear, []);
  assert.ok(questions.equipment.some(({ id }) => id === "size-shoe"));
  assert.ok(questions.equipment.some(({ id }) => id === "entry-requirements"));
  const all = [...questions.session, ...questions.equipment];
  const values: VenueGuestValues = Object.fromEntries(
    all.map(({ id, options, min }) => [id, options?.[0] ?? min ?? "EU 42"]),
  );
  assert.equal(venueGuestAnswerSnapshot(withGear, [], values)?.length, all.length);
  assert.equal(venueGuestAnswerSnapshot(venue, [], values), null);
});

test("class-specific choices follow the published class's spot capability", () => {
  const base = listing("class-spin");
  const activity = VENUE_ACTIVITY_CATALOG.find(({ id }) => id === base.activityId)!;
  const spot = activity.fields.find(({ label }) => label === "Spot selection")!;
  assert.ok(
    !venueGuestQuestions(base, []).session.some(
      ({ label }) => label === "Where would you like your bike?",
    ),
  );
  assert.ok(
    venueGuestQuestions({ ...base, attributes: { [spot.id]: true } }, []).session.some(
      ({ label }) => label === "Where would you like your bike?",
    ),
  );
});
