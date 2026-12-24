import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { openFlowDom } from "./helpers/flow-dom.js";

const at = "2030-06-01T18:00:00.000Z";
const names = ["Marsa", "Sfax", "Tunis", "Gabes"];
const entries = names.map((name, index) => ({
  id: `e${index}`,
  team: { id: `t${index}`, name, badgeUrl: null },
  status: "ACCEPTED",
  seed: index + 1,
  createdAt: at,
  canWithdraw: true,
  canManageLineup: false,
  canCoach: true,
}));
const match = (id: string, round: number, position: number, patch: object) => ({
  id,
  round,
  position,
  homeEntryId: null,
  awayEntryId: null,
  scheduledAt: null,
  venueLabel: null,
  homeScore: null,
  awayScore: null,
  homePenalties: null,
  awayPenalties: null,
  winnerEntryId: null,
  advancementMethod: null,
  completedAt: null,
  resultRevisions: 0,
  ...patch,
});
const cup = {
  id: "cup",
  name: "Cup",
  description: null,
  format: "ELEVEN_V_ELEVEN",
  competition: "KNOCKOUT",
  maxTeams: 4,
  timezone: "Africa/Tunis",
  status: "IN_PROGRESS",
  acceptedTeams: 4,
  championEntryId: null,
  createdAt: at,
  isOrganizer: true,
  entries,
  standings: [],
  matches: [
    match("m1", 1, 1, { homeEntryId: "e0", awayEntryId: "e1", scheduledAt: at }),
    match("m2", 1, 2, {
      homeEntryId: "e2",
      awayEntryId: "e3",
      homeScore: 1,
      awayScore: 1,
      homePenalties: 3,
      awayPenalties: 4,
      winnerEntryId: "e3",
      completedAt: at,
      resultRevisions: 2,
      resultSource: "MANUAL",
    }),
    match("m3", 2, 1, { awayEntryId: "e3" }),
  ],
};
const registration = {
  ...cup,
  id: "open",
  status: "REGISTRATION_OPEN",
  matches: [],
  entries: entries.map((entry, index) => ({
    ...entry,
    status: ["ACCEPTED", "PENDING", "INVITED", "WITHDRAWN"][index],
    ...(index === 2 ? { invitationRevision: 1 } : {}),
  })),
};
const setup = {
  revision: 1,
  status: "SETUP",
  coachSide: "HOME",
  refereeUserId: "u1",
  refereeName: null,
  reviewerUserId: null,
  agreed: { HOME: true, AWAY: false },
  ready: { HOME: false, AWAY: false },
  replacement: null,
  abandonment: null,
  canRequestAbandon: true,
  canCloseAbandoned: false,
  canReplaceReviewer: true,
  canStartSetup: true,
  canReady: true,
  canKickoff: false,
  appointmentCandidates: [],
};
const board = {
  tournamentId: "cup",
  tournamentMatchId: "m1",
  tournamentStatus: "IN_PROGRESS",
  competition: "KNOCKOUT",
  fixture: {
    home: { name: "Marsa", entryId: "e0", badgeUrl: null },
    away: { name: "Sfax", entryId: "e1", badgeUrl: null },
    scheduledAt: at,
    venueLabel: null,
    completed: false,
  },
  enabled: true,
  phase: "READY",
  periodNumber: 1,
  clockSeconds: 0,
  clockRunning: false,
  clockAnchorAt: null,
  kickedOffAt: null,
  rules: null,
  stoppage: null,
  stoppageTotals: { firstHalfSeconds: 0, secondHalfSeconds: 0 },
  announcedAddedMinutes: 0,
  score: { home: 0, away: 0 },
  lineup: { home: { frozen: false, players: [] }, away: { frozen: false, players: [] } },
  revision: 1,
  assignment: null,
  viewer: { role: "ORGANIZER", canControl: false, canManage: true, canReviewReport: false },
  report: null,
  timeline: [],
};

const { React, rtl } = await openFlowDom((url) => {
  const path = new URL(url).pathname;
  if (path.endsWith("/tournaments/cup")) return cup;
  if (path.endsWith("/tournaments/open")) return registration;
  if (path.endsWith("/tournaments")) return { items: [cup], nextCursor: "next" };
  if (path.endsWith("/coaching"))
    return {
      tournament: cup,
      entry: entries[0],
      totalRounds: 2,
      nextFixture: { matchId: "m1", round: 1, position: 1, opponent: null, scheduledAt: null },
      results: [],
    };
  if (path.endsWith("/referee")) return board;
  if (path.endsWith("/referee/setup")) return setup;
  if (path.endsWith("/managed")) return [];
  return { items: [], nextCursor: null };
});
const { MemoryRouter } = await import("react-router-dom");
const i18n = await import("@hooma/ui/i18n");
const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
const { HoomaIdentityScope } = await import("../packages/frontend/src/identity-scope.js");
const { TournamentDetailPage } =
  await import("../packages/frontend/src/tournaments/TournamentDetailPage.js");
const { TournamentFullBracketPage } =
  await import("../packages/frontend/src/tournaments/TournamentFullBracket.js");
const { TournamentsPage } = await import("../packages/frontend/src/tournaments/TournamentsPage.js");
const { TournamentCoachingBoardPage } =
  await import("../packages/frontend/src/tournaments/TournamentCoachingBoard.js");
const { TeamGameRefereePage } =
  await import("../packages/frontend/src/officiating/TeamGameRefereePage.js");

function open(page: React.ReactElement) {
  return rtl.render(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(
        HoomaIdentityScope,
        { accountId: "viewer" } as never,
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://api.test" } } as never,
          page,
        ),
      ),
    ),
  );
}

/** What a reader still sees or hears in Latin letters, apart from names and HOOMA itself. */
function latinLeft(container: HTMLElement): string[] {
  const words = [
    ...[...container.querySelectorAll("*")].flatMap((node) => [
      ...["aria-label", "placeholder"].map((name) => node.getAttribute(name) ?? ""),
      ...[...node.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? ""),
    ]),
  ];
  const known = new RegExp(`${names.join("|")}|Cup|HOOMA|@username`, "g");
  // Crest initials and the "VS" between two crests are marks, not wording.
  return words.filter(
    (text) =>
      !/^(?:[A-Z]{2}|vs)$/.test(text) &&
      /[A-Za-z]{2}/.test(text.replace(known, "").replace(/ vs /, "")),
  );
}

before(async () => {
  window.scrollTo = () => {};
  await i18n.setInterfaceProduct("teams");
  await i18n.changeInterfaceLanguage("ar", { explicit: false });
});
after(async () => {
  rtl.cleanup();
  await i18n.changeInterfaceLanguage("en", { explicit: false });
});

test("every tournament tab reads in Arabic", async () => {
  const view = open(React.createElement(TournamentDetailPage, { tournamentId: "cup" }));
  const tabs = await view.findByRole("navigation", { name: "أقسام البطولة" });
  for (const tab of tabs.querySelectorAll("button")) {
    rtl.fireEvent.click(tab);
    await rtl.act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    assert.deepEqual(latinLeft(view.container), [], tab.textContent ?? "");
  }
  rtl.cleanup();
});

test("the other tournament pages and the match officials page read in Arabic", async () => {
  for (const [name, page] of [
    ["list", React.createElement(TournamentsPage)],
    ["registration", React.createElement(TournamentDetailPage, { tournamentId: "open" })],
    [
      "played fixture",
      React.createElement(TournamentDetailPage, { tournamentId: "cup", matchId: "m2" }),
    ],
    ["full bracket", React.createElement(TournamentFullBracketPage, { tournamentId: "cup" })],
    [
      "coaching",
      React.createElement(TournamentCoachingBoardPage, { tournamentId: "cup", entryId: "e0" }),
    ],
    ["officials", React.createElement(TeamGameRefereePage, { gameId: "g1" })],
  ] as const) {
    const view = open(page);
    await rtl.waitFor(() => assert.ok(view.container.querySelector("h1")), { timeout: 2000 });
    await rtl.act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    assert.deepEqual(latinLeft(view.container), [], name);
    rtl.cleanup();
  }
});

test("a fixture that has not started says so once", async () => {
  const view = open(
    React.createElement(TournamentDetailPage, { tournamentId: "cup", matchId: "m1" }),
  );
  await view.findAllByText("قبل ضربة البداية");
  assert.equal(view.getAllByText("قبل ضربة البداية").length, 1);
  rtl.cleanup();
});
