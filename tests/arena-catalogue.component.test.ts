import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom";

const person = (username: string) => ({
  username,
  displayName: username.toUpperCase(),
  photoUrl: null,
  nickname: null,
});
const card = (id: string, one: string, other: string, seconds?: readonly [number, number]) => ({
  id,
  ruleSet: "RUN_V1",
  amount: 5000,
  state: seconds ? "COMPLETED" : "ACCEPTED",
  challenger: person(one),
  challenged: person(other),
  result: seconds ? { challengerScore: seconds[0], challengedScore: seconds[1] } : null,
});
const own = {
  id: "mine",
  sport: "RUNNING",
  ruleSet: "RUN_V1",
  amount: 5000,
  startsAt: null,
  place: null,
  status: "ACCEPTED",
  visibility: "PUBLIC",
  viewerRole: "CHALLENGER",
  challenger: { ...person("ana"), enrolled: true },
  challenged: { ...person("bo"), enrolled: true },
  resultProposals: [],
  createdAt: "2030-01-01T00:00:00.000Z",
  expiresAt: "2030-01-08T00:00:00.000Z",
  respondedAt: "2030-01-02T00:00:00.000Z",
  cancelledAt: null,
};
const me = {
  id: "u1",
  presentation: { username: "ana", displayName: "Ana", photoUrl: null, bio: null },
} as never;

async function open(
  viewer: typeof me | null,
  address: string,
  respond: (url: string) => unknown = () => undefined,
) {
  const asked: string[] = [];
  const { React, rtl } = await openFlowDom((url) => {
    asked.push(url);
    const special = respond(url);
    if (special !== undefined) return special;
    if (url.includes("/public/v1/arena/challenges"))
      return {
        items: [card("mine", "ana", "bo"), card("theirs", "cy", "dee", [1200, 1300])],
        nextCursor: null,
      };
    if (url.includes("/arena/athletes"))
      return { items: [{ ...person("bo"), sports: ["BOXING", "RUNNING"] }], nextCursor: null };
    if (url.endsWith("/arena/challenges")) return { items: [own], nextCursor: null };
    return { items: [], nextCursor: null };
  });
  window.history.replaceState(null, "", address);
  for (const key of ["location", "history"] as const)
    Object.defineProperty(globalThis, key, { value: window[key], configurable: true });
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { SportingArenaPage } = await import("../packages/frontend/src/arena/SportingArenaPage.js");
  const view = rtl.render(
    React.createElement(
      HoomaFrontendProvider,
      {
        transport: {
          baseUrl: "",
          authenticationHref: (to: string) => `/signin?returnTo=${encodeURIComponent(to)}`,
        },
      },
      React.createElement(SportingArenaPage, {
        me: viewer,
        accountLoading: false,
        accountError: "",
      }),
    ),
  );
  return { view, rtl, asked };
}

test("Challenges shows yours first, then everyone's without yours again", async () => {
  // An address sent in an earlier notification still opens it.
  const { view, rtl } = await open(me, "/gamers?section=challengers");
  assert.deepEqual(
    view
      .getByRole("navigation", { name: "Arena sections" })
      .textContent?.match(/Gladiators|Challenges|Catalogue|Arena|Champions Board/g),
    ["Gladiators", "Challenges", "Catalogue", "Arena"],
  );
  const mine = await view.findByRole("region", { name: "My challenges" });
  await rtl.within(mine).findByText("BO");
  rtl.within(mine).getByRole("button", { name: "Enter the result" });
  const all = view.getByRole("region", { name: "Across HOOMA" });
  await rtl.within(all).findByText("CY");
  rtl.within(all).getByText("20:00 – 21:40 · CY won");
  assert.equal(rtl.within(all).queryByText("BO"), null);
  rtl.cleanup();
});

test("a guest sees only what is public, and a failed public list leaves yours working", async () => {
  const guest = await open(null, "/gamers?section=challenges");
  await guest.view.findByText("CY");
  assert.equal(guest.view.queryByRole("region", { name: "My challenges" }), null);
  guest.view.getByRole("link", { name: "Sign in to see your challenges" });
  assert.equal(
    guest.asked.some((url) => url.includes("/api/v1/arena")),
    false,
    "nothing private is asked for",
  );
  guest.rtl.cleanup();

  const half = await open(me, "/gamers?section=challenges", (url) => {
    if (url.includes("/public/")) throw new Error("offline");
    return undefined;
  });
  await half.view.findByRole("button", { name: "Try again" });
  half.view.getByRole("button", { name: "Enter the result" });
  half.rtl.cleanup();
});

test("a challenge has its own page, and Back returns to the catalogue", async () => {
  const { view, rtl, asked } = await open(me, "/gamers?section=catalogue");
  const list = await view.findByRole("region", { name: "Catalogue" });
  assert.equal(rtl.within(list).getAllByRole("button").length, 8);
  rtl.fireEvent.click(rtl.within(list).getByRole("button", { name: /^Run/ }));
  assert.equal(window.location.search, "?section=catalogue&type=RUN_V1");
  const page = await view.findByRole("region", { name: "Run" });
  rtl.within(page).getByText("Fastest time wins");
  rtl.within(page).getByText("1 km, 3 km, 5 km or 10 km");
  await view.findByText("CY");
  assert.ok(asked.some((url) => url.includes("/athletes?sport=RUNNING")));
  assert.ok(asked.some((url) => url.includes("/challenges?ruleSet=RUN_V1")));

  rtl.fireEvent.click(await view.findByRole("button", { name: "Challenge BO" }));
  assert.equal(
    ((await view.findByRole("radio", { name: "Run" })) as HTMLInputElement).checked,
    true,
    "the challenge of this page is chosen already",
  );
  rtl.fireEvent.click(view.getByRole("button", { name: "Back" }));

  rtl.fireEvent.click(view.getByRole("button", { name: "Challenge by username" }));
  await view.findByLabelText("Who do you challenge?");
  rtl.fireEvent.click(view.getByRole("button", { name: "Back" }));

  window.history.back();
  await view.findByRole("region", { name: "Catalogue" });
  assert.equal(window.location.search, "?section=catalogue");
  rtl.cleanup();
});

test("a guest's challenge from the catalogue comes back to that challenge", async () => {
  const { view, rtl } = await open(null, "/gamers?section=catalogue&type=RUN_V1");
  const link = await view.findByRole("link", { name: "Challenge BO" });
  assert.equal(
    decodeURIComponent(link.getAttribute("href") ?? ""),
    "/signin?returnTo=/gamers?section=catalogue&type=RUN_V1&to=bo",
  );
  rtl.cleanup();
  const odd = await open(me, "/gamers?section=catalogue&type=CHESS");
  await odd.view.findByRole("region", { name: "Catalogue" });
  odd.rtl.cleanup();
});
