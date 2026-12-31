import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import test from "node:test";

const required = [
  "apps/api/src/modules/events/domain/event-policy.ts",
  "apps/api/src/modules/events/application/event.service.ts",
  "apps/api/src/modules/events/application/event.repository.ts",
  "apps/api/src/modules/events/infrastructure/prisma-event.repository.ts",
  "apps/api/src/modules/events/http/event.routes.ts",
];

async function migrationSources() {
  const directory = "packages/database/prisma/migrations";
  const entries = await readdir(directory, { withFileTypes: true });
  return Promise.all(
    entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => readFile(`${directory}/${entry.name}/migration.sql`, "utf8")),
  );
}

test("Events/Play uses the locked layered module structure", async () => {
  await Promise.all(required.map((path) => access(path)));
  const migrations = await migrationSources();
  assert.equal(
    migrations.some(
      (source) =>
        source.includes('CREATE TABLE "Event"') &&
        source.includes('CREATE TABLE "PlayEventDetails"'),
    ),
    true,
    "a committed migration must own the canonical Event and PlayEventDetails tables",
  );
});

test("Event schema keeps RSVP, formation, check-in, and temporary chat as explicit concepts", async () => {
  const schema = await readFile("packages/database/prisma/schema.prisma", "utf8");
  for (const model of [
    "Event",
    "PlayEventDetails",
    "EventRsvp",
    "Formation",
    "FormationSlot",
    "EventCheckIn",
    "EventChatRoom",
    "EventChatMessage",
  ]) {
    assert.match(schema, new RegExp(`model ${model}\\b`));
  }
  assert.match(schema, /expiresAt DateTime/);
});

test("PLAY create form requires a canonical Pitch or a complete manual venue", async () => {
  const contracts = await readFile("packages/contracts/src/index.ts", "utf8");
  const createPage = await readFile("packages/frontend/src/events/CreatePlayGame.tsx", "utf8");
  const picker = await readFile("packages/frontend/src/events/PlayVenuePicker.tsx", "utf8");

  assert.doesNotMatch(contracts, /Canonical Watch Places are only valid for WATCH events/);
  assert.match(contracts, /Choose a HOOMA Pitch or add a game location, not both/);
  assert.match(
    createPage,
    /<PlayVenuePicker\s+pitches=\{pitches\}\s+initialPlaceId=\{playPrefill\.placeId\}\s+initialManualVenue=\{replayPrefill\?\.manualVenue\}\s+\/>/,
  );
  assert.match(picker, /t\("wherePlaying"\)/);
  assert.match(picker, /<details/);
  assert.match(picker, /<summary/);
  assert.match(picker, /t\("otherLocation"\)/);
  assert.doesNotMatch(
    createPage,
    /playFindCountry|playCountryLookupNote|countryOverride|searchLocations/,
  );
  const request = await readFile("packages/frontend/src/events/play-create-request.ts", "utf8");
  assert.match(request, /!placeId && !address/);
  assert.match(picker, /name="placeId"/);
  assert.match(picker, /<PlayManualVenueFields/);
  const manualFields = await readFile(
    "packages/frontend/src/events/PlayManualVenueFields.tsx",
    "utf8",
  );
  assert.match(manualFields, /name="venueName"/);
  assert.match(manualFields, /name="address"/);
});

test("Public Event response has one shared contract authority", async () => {
  const sharedContract = await readFile("packages/contracts/src/events.ts", "utf8");
  const frontendApi = await readFile("packages/frontend/src/events/api.ts", "utf8");
  const repositoryContract = await readFile(
    "apps/api/src/modules/events/application/event.repository.ts",
    "utf8",
  );

  assert.match(sharedContract, /export type PublicEvent =/);
  assert.match(sharedContract, /export type PublicEventPage =/);
  assert.match(frontendApi, /from "@hooma\/contracts\/events"/);
  assert.doesNotMatch(frontendApi, /export type PublicEvent = \{/);
  assert.match(repositoryContract, /from "@hooma\/contracts\/events"/);
  assert.match(repositoryContract, /Promise<PublicEventPage>/);
});

test("RSVP implementation locks an Event row before capacity decision", async () => {
  const repo = await readFile(
    "apps/api/src/modules/events/infrastructure/prisma-event.repository.ts",
    "utf8",
  );
  assert.match(repo, /FOR UPDATE/);
  assert.match(repo, /WAITLISTED/);
});

test("Play Again puts one blank schedule before venue; fresh creation keeps venue first", async () => {
  const page = await readFile("packages/frontend/src/events/CreatePlayGame.tsx", "utf8");
  const prefill = await readFile("packages/frontend/src/events/play-event-prefill.ts", "utf8");
  assert.match(
    page,
    /playPrefill\.isPlayAgain \? \([\s\S]*?\{scheduleFields\}[\s\S]*?<PlayVenuePicker[\s\S]*?\{!playPrefill\.isPlayAgain \? \([\s\S]*?\{scheduleFields\}/,
  );
  assert.match(prefill, /startsAt: watchMode \|\| isPlayAgain \? ""/);
  assert.match(prefill, /endsAt: watchMode \|\| isPlayAgain \? ""/);
});

test("Play sends only manual geography and reads Pitch geography from the canonical Place", async () => {
  const page = await readFile("packages/frontend/src/events/play-create-request.ts", "utf8");
  const repo = await readFile(
    "apps/api/src/modules/events/infrastructure/prisma-event.repository.ts",
    "utf8",
  );
  assert.match(page, /placeId \? \{\} : readVenueGeography\(data\)/);
  assert.doesNotMatch(page, /countryFromVenueAddress/);
  assert.match(
    repo,
    /venueCountryCode: event\.placeId\s*\?\s*\(event\.place\?\.countryCode \?\? null\)/,
  );
});

test("older matches retain their pitch type without calling it a surface", async () => {
  const page = await readFile("packages/frontend/src/events/PlayMatchFacts.tsx", "utf8");
  assert.match(
    page,
    /play\?\.pitchSurface \? \([\s\S]*?t\("pitchSurface"\)[\s\S]*?\) : \([\s\S]*?t\("pitchType"\)[\s\S]*?pretty\(play\?\.pitchType\)/,
  );
});
