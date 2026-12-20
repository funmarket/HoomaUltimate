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
  const picker = await readFile("packages/frontend/src/events/PlayVenuePicker.tsx", "utf8");

  assert.doesNotMatch(contracts, /Canonical Watch Places are only valid for WATCH events/);
  assert.match(contracts, /Choose a HOOMA Pitch or add a game location, not both/);
  assert.match(
    createPage,
    /<PlayVenuePicker\s+pitches=\{pitches\}\s+initialPlaceId=\{playPrefill\.placeId\}\s+allowManualVenue=\{!playPrefill\.pitchBookingId\}\s+initialManualVenue=\{replayPrefill\?\.manualVenue\}\s+\/>/,
  );
  assert.match(picker, /t\("wherePlaying"\)/);
  assert.match(picker, /<details/);
  assert.match(picker, /<summary/);
  assert.match(
    picker,
    /<\/details>\s+\{allowManualVenue \? \([\s\S]*onClick=\{chooseManual\}[\s\S]*t\("otherLocation"\)/,
  );
  const pitchResults = picker.slice(
    picker.indexOf("matchingPitches.slice"),
    picker.indexOf("!matchingPitches.length"),
  );
  assert.match(pitchResults, /className="play-venue-picker__pitch"[\s\S]*choosePitch\(place.id\)/);
  assert.doesNotMatch(pitchResults, /game-location-picker__result/);
  assert.doesNotMatch(
    createPage,
    /playFindCountry|playCountryLookupNote|countryOverride|searchLocations/,
  );
  assert.match(createPage, /!placeId && \(!venueName \|\| !address\)/);
  assert.match(picker, /name="placeId"/);
  assert.match(picker, /name="venueName"/);
  assert.match(picker, /name="address"/);
  const playForm = createPage.slice(createPage.indexOf('<section className="play-create-game"'));
  assert.match(playForm, /<header className="play-create-game__header">[\s\S]*?<h1/);
  assert.match(playForm, /<form className="play-create-game__form" onSubmit=\{submitPlay\}>/);
  assert.equal([...playForm.matchAll(/<form\b/g)].length, 1);
  assert.doesNotMatch(playForm, /<dialog|className="event-form panel"/);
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
  const page = await readFile("packages/frontend/src/events/CreateEventPage.tsx", "utf8");
  const prefill = await readFile("packages/frontend/src/events/play-event-prefill.ts", "utf8");
  assert.match(
    page,
    /playPrefill\.isPlayAgain \? \([\s\S]*?\{scheduleFields\}[\s\S]*?<PlayVenuePicker[\s\S]*?\{!playPrefill\.isPlayAgain \? scheduleFields : null\}/,
  );
  assert.match(prefill, /startsAt: watchMode \|\| isPlayAgain \? ""/);
  assert.match(prefill, /endsAt: watchMode \|\| isPlayAgain \? ""/);
});

test("venue country comes from the chosen Pitch or the submitted address, not stale form state", async () => {
  const page = await readFile("packages/frontend/src/events/CreateEventPage.tsx", "utf8");
  assert.match(
    page,
    /pitches\.find\(\(pitch\) => pitch\.place\.id === placeId\)\?\.place\.countryCode/,
  );
  assert.match(page, /countryFromVenueAddress\(address, language\)/);
  assert.doesNotMatch(page, /name="country|countryOverride|setPitchCountry/);
});

test("older matches retain their pitch type without calling it a surface", async () => {
  const page = await readFile("packages/frontend/src/events/EventDetailPage.tsx", "utf8");
  assert.match(
    page,
    /play\?\.pitchSurface \? \([\s\S]*?t\("pitchSurface"\)[\s\S]*?\) : \([\s\S]*?t\("pitchType"\)[\s\S]*?pretty\(play\?\.pitchType\)/,
  );
});

test("Play match links distinguish the referee's record from the current match board", async () => {
  const detail = await readFile("packages/frontend/src/events/EventDetailPage.tsx", "utf8");
  assert.match(detail, /to="\/referee\/center\/record">\s*\{t\("refereeBoard"\)\}/);
  assert.match(
    detail,
    /to=\{refereeFixtureHref\(\{ type: "PLAY", eventId \}\)\}\s*>\s*\{t\("matchRefereeBoard"\)\}/,
  );
});

test("Play referee picker waits for the account and resets when its identity changes", async () => {
  const page = await readFile("packages/frontend/src/events/CreateEventPage.tsx", "utf8");
  const picker = await readFile("packages/frontend/src/events/PlayCreateRefereeField.tsx", "utf8");
  assert.match(
    page,
    /<PlayCreateRefereeField\s+key=\{me\?\.id\}[\s\S]*?\sbusy=\{pending \|\| !me\}\s*\/>/,
  );
  assert.match(picker, /aria-label=\{t\("refereeCreateOptional"\)\}[\s\S]*?disabled=\{busy\}/);
});

test("Play referee picker shows self-officiating copy only for the organizer's handle", async () => {
  const picker = await readFile("packages/frontend/src/events/PlayCreateRefereeField.tsx", "utf8");
  assert.match(
    picker,
    /const selectedUsername = refereeUsernameSchema\.safeParse\(username\)\.data;/,
  );
  assert.match(
    picker,
    /selectedUsername === organizer\?\.username\s*\? "refereeCreateSelfReady"\s*:\s*"refereeCreatePending"/,
  );
  for (const locale of ["en", "ar", "fr", "de", "it", "es", "pt-BR"]) {
    const catalog = await readFile(`packages/ui/src/i18n/catalogs/${locale}/play.ts`, "utf8");
    assert.match(catalog, /refereeCreateSelfReady: ".+"/);
  }
});

test("Play venue choices share a row with a full-width dropdown and a separate manual form", async () => {
  const picker = await readFile("packages/frontend/src/events/PlayVenuePicker.tsx", "utf8");
  const css = await readFile("packages/frontend/src/events/play.css", "utf8");
  assert.match(
    picker,
    /className="play-venue-picker__choices">[\s\S]*?<details[\s\S]*?<\/details>[\s\S]*?className="play-venue-picker__manual-choice game-location-picker__choice-control"[\s\S]*?<\/button>[\s\S]*?<\/div>[\s\S]*?className="game-location-picker__manual"/,
  );
  assert.match(
    css,
    /\.play-venue-picker__choices:has\(> \.play-venue-picker__manual-choice\) \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/,
  );
  assert.match(css, /\.play-venue-picker__dropdown \{[^}]*grid-column: 1 \/ -1;/);
  assert.match(picker, /<summary className="game-location-picker__choice-control"/);
  assert.doesNotMatch(css, /--hooma-play-manual-venue/);
  const sharedCss = await readFile("packages/frontend/src/game-location/game-location.css", "utf8");
  assert.match(
    sharedCss,
    /\.game-location-picker__choice-control,[\s\S]*?border-radius: 14px;\s*background: transparent;/,
  );
});
