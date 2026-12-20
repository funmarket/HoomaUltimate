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
  const createPage = await readFile("packages/frontend/src/events/CreateEventPage.tsx", "utf8");
  const picker = await readFile(
    "packages/frontend/src/game-location/GameLocationPicker.tsx",
    "utf8",
  );

  assert.doesNotMatch(contracts, /Canonical Watch Places are only valid for WATCH events/);
  assert.match(contracts, /Choose a HOOMA Pitch or add a game location, not both/);
  assert.match(
    createPage,
    /<GameLocationPicker\s+play\s+required\s+pitches=\{pitches\}\s+initialPlaceId=\{playPrefill\.placeId\}\s+onCountryChange=\{setPitchCountry\}\s+onManualAddressChange=\{changeManualAddress\}\s+\/>/,
  );
  assert.match(picker, /Where are you playing\?/);
  assert.match(picker, /!required \? <small>\{t\("optional", "Optional"\)\}<\/small>/);
  assert.match(createPage, /!placeId && \(!venueName \|\| !address\)/);
  assert.match(picker, /name="placeId"/);
  assert.match(picker, /name="venueName"/);
  assert.match(picker, /name="address"/);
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
