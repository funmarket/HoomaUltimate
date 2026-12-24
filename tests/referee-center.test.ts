import assert from "node:assert/strict";
import test from "node:test";
import { refereeCenterQuerySchema } from "@hooma/contracts/officiating";
import {
  refereeFixtureHref,
  refereeLocalDay,
} from "../packages/frontend/src/officiating/referee-center-path.js";

test("Center navigates directly to the four existing Board entry points", () => {
  assert.equal(refereeFixtureHref({ type: "PLAY", eventId: "play" }), "/events/play/referee");
  assert.equal(
    refereeFixtureHref({ type: "TEAM_GAME", gameId: "game" }),
    "/teams/games/game/referee",
  );
  assert.equal(
    refereeFixtureHref({ type: "TOURNAMENT", tournamentId: "cup", matchId: "match" }),
    "/tournaments/cup/matches/match",
  );
  assert.equal(
    refereeFixtureHref({ type: "PRIVATE", fixtureId: "private" }),
    "/referee/private/private",
  );
  assert.equal(
    refereeFixtureHref({ type: "PLAY", eventId: "one/two" }),
    "/events/one%2Ftwo/referee",
  );
});

test("Calendar accepts a bounded month window and formats local days without using the UTC date slice", () => {
  const localEndOfDay = new Date(2026, 11, 31, 23, 30);
  assert.equal(refereeLocalDay(localEndOfDay), "2026-12-31");
  assert.equal(
    refereeCenterQuerySchema.safeParse({
      destination: "calendar",
      from: "2026-03-01T05:00:00.000Z",
      until: "2026-04-01T04:00:00.000Z",
    }).success,
    true,
  );
  assert.equal(
    refereeCenterQuerySchema.safeParse({
      destination: "calendar",
      from: "2026-03-01T05:00:00.000Z",
      until: "2026-05-01T04:00:00.000Z",
    }).success,
    false,
  );
  assert.equal(
    refereeCenterQuerySchema.safeParse({ destination: "my-games", lifecycle: "LIVE", limit: "41" })
      .success,
    false,
  );
  assert.equal(
    refereeCenterQuerySchema.safeParse({ destination: "record", lifecycle: "LIVE" }).success,
    false,
  );
});
