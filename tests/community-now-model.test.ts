import assert from "node:assert/strict";
import test from "node:test";
import {
  COMMUNITY_NOW_SLIDE_LIMIT,
  buildCommunityNowSlides,
  selectCommunityNowSlide,
  normalizeCommunityNowCards,
  type CommunityNowSourceItem,
} from "../packages/frontend/src/discovery/community-now-model.ts";

const kickoff = "2026-12-21T18:00:00Z";
const playFacts = {
  id: "match",
  kind: "PLAY_MATCH",
  title: "Evening match",
} satisfies CommunityNowSourceItem;
const play = { ...playFacts, scheduledAt: kickoff };
const pitch = {
  id: "pitch-card",
  kind: "PITCH_RENTAL",
  placeId: "venue",
  placeName: "North Pitch",
  fieldName: "Field 2",
  state: "AWAITING_CONFIRMATION",
  scheduledAt: "2026-12-21T19:30:00+02:00",
  endsAt: "2026-12-21T20:30:00+02:00",
} satisfies CommunityNowSourceItem;
const ride = {
  id: "ride",
  kind: "RIDE_NEEDED",
  communityId: "hooma",
  destinationLabel: "North Pitch",
  pickupAreaLabel: "Downtown",
  passengerCount: 2,
  scheduledAt: "2026-12-21T19:15:00+01:00",
} satisfies CommunityNowSourceItem;

test("mixed cards sort by instant while retaining the original schedule for display", () => {
  const input = [ride, play, pitch];
  const cards = normalizeCommunityNowCards(input);

  assert.deepEqual(
    cards.map((card) => card.kind),
    ["PITCH_RENTAL", "PLAY_MATCH", "RIDE_NEEDED"],
  );
  assert.equal(cards[0]?.scheduledInstant, Date.parse("2026-12-21T17:30:00Z"));
  assert.equal(cards[0]?.scheduledAt, pitch.scheduledAt);
  assert.deepEqual(
    input.map((item) => item.id),
    [ride.id, play.id, pitch.id],
  );
});

test("equal instants resolve by the fixed card-type order and then domain ID", () => {
  const input = [
    { ...ride, scheduledAt: "2026-12-21T17:00:00-01:00", id: "a" },
    { ...play, id: "z" },
    { ...pitch, scheduledAt: "2026-12-21T19:00:00+01:00", id: "a" },
    { ...play, id: "a" },
  ];
  const keys = (items: readonly CommunityNowSourceItem[]) =>
    normalizeCommunityNowCards(items).map((card) => [card.kind, card.id]);
  const expected = [
    ["PLAY_MATCH", "a"],
    ["PLAY_MATCH", "z"],
    ["PITCH_RENTAL", "a"],
    ["RIDE_NEEDED", "a"],
  ];

  assert.deepEqual(keys(input), expected);
  assert.deepEqual(keys([...input].reverse()), expected);
});

test("null or omitted optional facts stay unknown and zero remaining seats stays full", () => {
  const [unknown, full, uncapped, rental] = normalizeCommunityNowCards([
    { ...play, id: "a", coverUrl: null },
    { ...play, id: "b", availability: { kind: "LIMITED", remainingSeats: 0 } },
    { ...play, id: "c", availability: { kind: "UNCAPPED" } },
    { ...pitch, scheduledAt: kickoff, proposal: null },
  ]);

  assert.ok(unknown?.kind === "PLAY_MATCH");
  assert.equal(unknown.coverUrl, null);
  assert.equal(unknown.venueLabel, null);
  assert.equal(unknown.availability, null);
  assert.equal(unknown.joinStatus, null);
  assert.ok(full?.kind === "PLAY_MATCH" && uncapped?.kind === "PLAY_MATCH");
  assert.deepEqual(full.availability, { kind: "LIMITED", remainingSeats: 0 });
  assert.deepEqual(uncapped.availability, { kind: "UNCAPPED" });
  assert.ok(rental?.kind === "PITCH_RENTAL");
  assert.equal(rental.timeZone, null);
  assert.equal(rental.playEventId, null);
  assert.equal(rental.proposal, null);
  assert.equal(rental.state, "AWAITING_CONFIRMATION");
});

test("missing, malformed and ambiguous schedule instants are refused without dropping valid cards", () => {
  const invalidDates = [null, "", "2026-02-30T12:00:00Z", "2026-12-21T09:00:00", "yesterday"];
  const cards = normalizeCommunityNowCards([
    playFacts,
    ...invalidDates.map((scheduledAt) => ({ ...play, scheduledAt })),
    { ...pitch, endsAt: "invalid" },
    { ...pitch, endsAt: pitch.scheduledAt },
    ride,
  ]);

  assert.deepEqual(
    cards.map((card) => card.id),
    [ride.id],
  );
});

test("variant actions use the owning resource and exclude other action types and legacy fields", () => {
  const proposal = {
    counts: { going: 2, maybe: 0, notGoing: 1 },
    myStatus: "GOING" as const,
    promotedEntryId: null,
    canPromote: true,
  };
  const legacyPitch = {
    ...pitch,
    proposal,
    playEventId: "other-game",
    sharedBy: "legacy identity",
  };
  const legacyRide = { ...ride, id: "ride/1", communityId: "a&b", note: "private fixture note" };
  const [rental, game, request] = normalizeCommunityNowCards([
    { ...play, id: "game/1", joinStatus: "CAN_WAITLIST" },
    { ...legacyPitch, placeId: "place/1" },
    legacyRide,
  ]);

  assert.ok(game?.kind === "PLAY_MATCH");
  assert.equal(game.viewGameHref, "/events/game%2F1");
  assert.equal(game.joinStatus, "CAN_WAITLIST");
  assert.equal("viewPitchHref" in game, false);
  assert.ok(rental?.kind === "PITCH_RENTAL");
  assert.equal(rental.id, pitch.id);
  assert.equal(rental.viewPitchHref, "/pitch/place%2F1");
  assert.deepEqual(rental.proposal, proposal);
  assert.equal(rental.playEventId, "other-game");
  for (const forbidden of ["sharedBy", "viewGameHref", "joinStatus"]) {
    assert.equal(forbidden in rental, false);
  }
  assert.ok(request?.kind === "RIDE_NEEDED");
  assert.equal(request.openRideHref, "/rides/requests/ride%2F1?community=a%26b");
  assert.equal(request.passengerCount, 2);
  for (const forbidden of ["note", "availability", "proposal", "joinStatus"]) {
    assert.equal(forbidden in request, false);
  }
});

test("normalization preserves authorized in-progress bookings and leaves the 12-slide cap to pairing", () => {
  const cards = normalizeCommunityNowCards([
    { ...pitch, scheduledAt: "2020-01-01T17:30:00Z", endsAt: "2030-01-01T18:30:00Z" },
    ...Array.from({ length: 12 }, (_, index) => ({ ...play, id: `match-${index}` })),
  ]);

  assert.equal(COMMUNITY_NOW_SLIDE_LIMIT, 12);
  assert.equal(cards.length, 13);
  assert.equal(cards[0]?.kind, "PITCH_RENTAL");
});

test("exact pairs sort at the earlier time while keeping both domain schedules and links", () => {
  const rental = { ...pitch, playEventId: play.id };
  const cards = normalizeCommunityNowCards([play, rental, ride]);
  const [combined, separateRide] = buildCommunityNowSlides(cards, true);
  assert.equal(combined?.card.kind, "PLAY_MATCH");
  assert.equal(combined?.scheduledInstant, Date.parse(rental.scheduledAt));
  assert.equal(combined?.card.scheduledAt, play.scheduledAt);
  assert.equal(combined?.linkedPitch?.scheduledAt, rental.scheduledAt);
  assert.equal(combined?.linkedPitch?.viewPitchHref, "/pitch/venue");
  assert.equal(separateRide?.card.kind, "RIDE_NEEDED");
  assert.equal(buildCommunityNowSlides(cards, false).length, 3);
});

test("missing or out-of-window links stay standalone and pairing precedes the 12-slide cap", () => {
  const missing = normalizeCommunityNowCards([{ ...pitch, playEventId: "not-returned" }, play]);
  const standalone = buildCommunityNowSlides(missing, true)[0];
  assert.equal(standalone?.card.kind, "PITCH_RENTAL");
  assert.equal(standalone?.linkedPitch, null);
  assert.equal(standalone && "viewGameHref" in standalone.card, false);
  const many = normalizeCommunityNowCards([
    { ...pitch, playEventId: play.id },
    play,
    ...Array.from({ length: 11 }, (_, index) => ({ ...ride, id: "ride-" + index })),
  ]);
  const slides = buildCommunityNowSlides(many, true);
  assert.equal(slides.length, 12);
  assert.equal(slides.filter(({ card }) => card.kind === "RIDE_NEEDED").length, 11);
  assert.equal(slides[0]?.linkedPitch?.id, pitch.id);
});

test("active identity survives insertion and falls to the nearest surviving slide on removal", () => {
  const old = buildCommunityNowSlides(normalizeCommunityNowCards([play, pitch, ride]), true);
  const active = old[1]?.id;
  assert.ok(active);
  const current = buildCommunityNowSlides(
    normalizeCommunityNowCards([
      { ...pitch, id: "earlier", scheduledAt: "2030-11-01T00:00:00Z", endsAt: null },
      play,
      pitch,
      ride,
    ]),
    true,
  );
  assert.equal(selectCommunityNowSlide(active, old, current), active);
  const remaining = current.filter(({ id }) => id !== active);
  assert.equal(selectCommunityNowSlide(active, old, remaining), old[2]?.id);
  assert.equal(selectCommunityNowSlide(active, old, []), null);
});

test("Open Match cards preserve the canonical venue link and reject exhausted capacity", () => {
  const match = {
    kind: "VENUE_OPEN_MATCH" as const,
    id: "open-1",
    listingId: "padel/1",
    title: "Padel",
    placeName: "Padel club",
    coverUrl: null,
    scheduledAt: kickoff,
    endsAt: new Date(Date.parse(kickoff) + 3_600_000).toISOString(),
    timeZone: "Africa/Tunis",
    remaining: 2,
  };
  const values = normalizeCommunityNowCards([match, { ...match, id: "closed", remaining: 0 }]);
  assert.equal(values.length, 1);
  const open = values[0]!;
  assert.ok(open.kind === "VENUE_OPEN_MATCH");
  assert.equal(open.viewVenueHref, "/athletes/venues/padel%2F1?match=open-1");
});
