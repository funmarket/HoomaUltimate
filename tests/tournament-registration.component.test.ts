import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom.js";

const team = (id: string, name: string) => ({
  id,
  name,
  slug: id,
  motto: null,
  city: "Tunis",
  houma: "Marsa",
  badgeUrl: null,
  bannerUrl: null,
  communityId: null,
  _count: { players: 0 },
  memberPreview: [],
});

test("teams to invite are listed at once, narrow while typing, and are invited from their row", async () => {
  const { React, rtl } = await openFlowDom(() => ({}));
  const { TournamentInviteForm } =
    await import("../packages/frontend/src/tournaments/TournamentInviteForm.js");
  const searches: Array<[string, string | undefined]> = [];
  const invited: string[] = [];
  let fail = false;
  const searchTeams = async (search: string, cursor?: string) => {
    searches.push([search, cursor]);
    if (fail) throw new Error("down");
    if (search) return { items: [team("t-b", "Raiders")], nextCursor: null };
    return cursor
      ? { items: [team("t-c", "Eagles")], nextCursor: null }
      : { items: [team("t-a", "Entered"), team("t-b", "Raiders")], nextCursor: "next" };
  };
  const view = rtl.render(
    React.createElement(TournamentInviteForm, {
      excludedTeams: new Set(["t-a"]),
      busy: false,
      searchTeams,
      invite: async (id: string) => Boolean(invited.push(id)),
    }),
  );
  await view.findByRole("button", { name: "Invite Raiders" });
  assert.equal(view.queryByText("Entered"), null);
  assert.equal(view.queryByRole("button", { name: "Find teams" }), null);

  // More teams join the list instead of replacing it.
  rtl.fireEvent.click(view.getByRole("button", { name: "Load more Teams" }));
  await view.findByRole("button", { name: "Invite Eagles" });
  assert.ok(view.getByRole("button", { name: "Invite Raiders" }));

  // Typing searches by itself, once per pause.
  const box = view.getByRole("searchbox");
  rtl.fireEvent.change(box, { target: { value: "Ra" } });
  rtl.fireEvent.change(box, { target: { value: "Raid" } });
  await rtl.waitFor(() => assert.deepEqual(searches.at(-1), ["Raid", undefined]));
  assert.equal(
    searches.some(([search]) => search === "Ra"),
    false,
  );
  rtl.fireEvent.click(await view.findByRole("button", { name: "Invite Raiders" }));
  assert.deepEqual(invited, ["t-b"]);

  // A failed read says so and can be tried again.
  fail = true;
  rtl.fireEvent.change(box, { target: { value: "Zed" } });
  await view.findByRole("alert");
  fail = false;
  rtl.fireEvent.click(view.getByRole("button", { name: "Try again" }));
  await view.findByRole("button", { name: "Invite Raiders" });
  rtl.cleanup();
});

test("challenges sit in received and sent lists on the shared card with only their own actions", async () => {
  const { React, rtl } = await openFlowDom(() => ({}));
  const { TeamChallengeBoard } =
    await import("../packages/frontend/src/teams/TeamChallengeBoard.js");
  const challenge = (id: string, status: "PENDING" | "DECLINED") => ({
    id,
    status,
    challengerTeamId: "a",
    challengedTeamId: "b",
    format: "SEVEN_V_SEVEN",
    proposedAt: null,
    placeId: null,
    venueName: null,
    address: null,
    place: null,
    message: null,
    challengerTeam: { id: "a", name: "Alpha" },
    challengedTeam: { id: "b", name: "Beta" },
  });
  const calls: string[] = [];
  const record = (name: string) => async (id: string) => void calls.push(`${name} ${id}`);
  const view = rtl.render(
    React.createElement(TeamChallengeBoard, {
      api: {
        acceptChallenge: record("accept"),
        declineChallenge: record("decline"),
        cancelChallenge: record("cancel"),
      } as never,
      incoming: [challenge("in", "PENDING"), challenge("old", "DECLINED")],
      outgoing: [challenge("out", "PENDING")],
      onRun: async (action: () => Promise<unknown>) => void (await action()),
    }),
  );
  const received = rtl.within(view.getByRole("region", { name: "Challenges received" }));
  const sent = rtl.within(view.getByRole("region", { name: "Challenges sent" }));
  assert.equal(received.getAllByRole("article").length, 2);
  assert.equal(received.getAllByRole("button").length, 2);
  assert.ok(sent.getByText("7 v 7"));
  assert.ok(sent.getByText("Time later"));
  assert.equal(sent.queryByRole("button", { name: "Accept" }), null);
  assert.equal(
    sent.getByRole("link", { name: "Open" }).getAttribute("href"),
    "/teams/challenges/out",
  );
  rtl.fireEvent.click(received.getByRole("button", { name: "Accept" }));
  await rtl.waitFor(() => assert.deepEqual(calls, ["accept in"]));
  rtl.fireEvent.click(sent.getByRole("button", { name: "Cancel" }));
  await rtl.waitFor(() => assert.deepEqual(calls, ["accept in", "cancel out"]));
  rtl.cleanup();
});

test("Tournament registration distinguishes loading, empty, signed out and retryable failure", async () => {
  const { React, rtl } = await openFlowDom(() => ({}));
  const { TournamentEnterTeam } =
    await import("../packages/frontend/src/tournaments/TournamentEnterTeam.js");
  const { HoomaApiError } = await import("../packages/frontend/src/http.js");
  const entered: string[] = [];
  const mount = (loadManagedTeams: () => Promise<unknown>, enteredTeams = new Set<string>()) =>
    rtl.render(
      React.createElement(TournamentEnterTeam, {
        enteredTeams,
        accountHref: "/account",
        busy: false,
        loadManagedTeams: loadManagedTeams as never,
        enter: async (id: string) => Boolean(entered.push(id)),
      }),
    );

  let reads = 0;
  let view = mount(
    async () => {
      if (++reads === 1) throw new Error("down");
      return [team("t-a", "Alpha"), team("t-b", "Beta")];
    },
    new Set(["t-a"]),
  );
  assert.ok(view.getByRole("status"));
  await view.findByRole("alert");
  rtl.fireEvent.click(view.getByRole("button", { name: "Try again" }));
  rtl.fireEvent.click(await view.findByRole("button", { name: "Enter Beta" }));
  assert.deepEqual(entered, ["t-b"]);
  assert.equal(view.queryByRole("button", { name: "Enter Alpha" }), null);
  rtl.cleanup();

  view = mount(async () => []);
  await view.findByText("You have no other team to enter.");
  rtl.cleanup();

  view = mount(async () => {
    throw new HoomaApiError("Sign in", 401, "AUTH_REQUIRED");
  });
  const account = await view.findByRole("link", { name: "Create an account to enter a team" });
  assert.equal(account.getAttribute("href"), "/account");
  rtl.cleanup();
});
