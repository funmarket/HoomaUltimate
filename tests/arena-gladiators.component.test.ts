import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom";

const person = (username: string, sports: string[]) => ({
  username,
  displayName: username.toUpperCase(),
  photoUrl: null,
  nickname: null,
  sports,
});
const me = {
  id: "u1",
  presentation: { username: "ana", displayName: "Ana", photoUrl: null, bio: null },
} as never;

type Call = { url: string; method: string; body: unknown };

async function open(
  viewer: typeof me | null,
  address: string,
  respond: (url: string) => unknown = () => undefined,
) {
  const calls: Call[] = [];
  let shown = false;
  const { React, rtl } = await openFlowDom((url, init) => {
    calls.push({
      url,
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    const special = respond(url);
    if (special !== undefined) return special;
    if (url.includes("/arena/enrollment")) {
      if (url.endsWith("/shown"))
        shown = (JSON.parse(String(init?.body)) as { shown: boolean }).shown;
      return { enrolled: true, nickname: null, sports: ["BOXING"], shown, updatedAt: null };
    }
    if (url.includes("sport=BOXING"))
      return { items: [person("bo", ["BOXING", "RUNNING"])], nextCursor: null };
    if (url.includes("/arena/athletes"))
      return {
        items: [
          person("ana", ["BOXING"]),
          person("bo", ["BOXING", "RUNNING"]),
          person("cy", ["FOOTBALL"]),
        ],
        nextCursor: null,
      };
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
        Whistle: ({ username, onClose }: { username: string; onClose: () => void }) =>
          React.createElement("button", { onClick: onClose }, `Whistle window ${username}`),
      }),
    ),
  );
  return { view, rtl, calls };
}

test("an athlete finds another, whistles them and challenges them from their card", async () => {
  const { view, rtl, calls } = await open(me, "/gamers?section=gladiators");
  const bo = await view.findByRole("article", { name: "BO" });
  const cy = view.getByRole("article", { name: "CY" });
  assert.equal(view.queryByRole("article", { name: "ANA" }), null, "you are not in your own list");
  assert.equal(
    rtl.within(cy).queryByRole("button", { name: "Challenge CY" }),
    null,
    "HOOMA has no football challenge",
  );

  rtl.fireEvent.click(rtl.within(bo).getByRole("button", { name: "Whistle BO" }));
  rtl.fireEvent.click(await view.findByRole("button", { name: "Whistle window bo" }));
  assert.equal(view.queryByRole("button", { name: "Whistle window bo" }), null);

  rtl.fireEvent.click(view.getByRole("button", { name: "Boxing" }));
  await rtl.waitFor(() => assert.equal(view.queryByRole("article", { name: "CY" }), null));

  rtl.fireEvent.click(view.getByRole("button", { name: "Challenge BO" }));
  const boxing = await view.findByLabelText("Boxing match");
  assert.equal((boxing as HTMLInputElement).checked, true, "a sport you share comes first");
  assert.equal(view.queryByLabelText("Who do you challenge?"), null);
  rtl.fireEvent.click(view.getByLabelText("Run"));
  rtl.fireEvent.click(view.getByLabelText("5 km"));
  rtl.fireEvent.click(view.getByLabelText("Everyone"));
  view.getByText("Everyone sees the two of you and the result. Never the time or place.");
  rtl.fireEvent.click(view.getByRole("button", { name: "Send challenge" }));
  await rtl.waitFor(() =>
    assert.deepEqual(
      calls.find((call) => call.method === "POST" && call.url.endsWith("/challenges"))?.body,
      {
        username: "bo",
        ruleSet: "RUN_V1",
        amount: 5000,
        visibility: "PUBLIC",
        startsAt: null,
        place: null,
      },
    ),
  );
  rtl.cleanup();
});

test("showing yourself is off until you switch it on", async () => {
  const { view, rtl, calls } = await open(me, "/gamers?section=gladiators");
  const show = (await view.findByRole("switch", {
    name: /Show me to athletes/,
  })) as HTMLInputElement;
  assert.equal(show.checked, false);
  view.getByText("Off. Only people who know your username can challenge you.");
  rtl.fireEvent.click(show);
  await view.findByText("On. Everyone can see your name, photo, nickname and sports here.");
  assert.deepEqual(calls.find((call) => call.url.endsWith("/shown"))?.body, { shown: true });
  rtl.cleanup();
});

test("a guest sees athletes, and signing in returns to the one they chose", async () => {
  const guest = await open(null, "/gamers?section=gladiators");
  const link = await guest.view.findByRole("link", { name: "Challenge BO" });
  assert.equal(
    decodeURIComponent(link.getAttribute("href") ?? ""),
    "/signin?returnTo=/gamers?section=gladiators&to=bo",
  );
  assert.equal(
    guest.calls.some((call) => call.url.includes("/enrollment")),
    false,
  );
  guest.rtl.cleanup();

  const back = await open(me, "/gamers?section=gladiators&to=bo");
  await back.view.findByLabelText("Boxing match");
  assert.equal(window.location.search, "?section=gladiators", "opens once, not on every visit");
  back.rtl.cleanup();
});

test("a guest who chose someone further down the list still gets the form", async () => {
  const { view, rtl } = await open(me, "/gamers?section=gladiators&to=zed");
  await view.findByText("Challenge @zed");
  rtl.cleanup();
});

test("more athletes are added below, each once", async () => {
  const { view, rtl } = await open(me, "/gamers?section=gladiators", (url) =>
    url.includes("cursor=next")
      ? { items: [person("dee", ["MMA"])], nextCursor: null }
      : url.includes("/arena/athletes")
        ? { items: [person("bo", ["BOXING"])], nextCursor: "next" }
        : undefined,
  );
  rtl.fireEvent.click(await view.findByRole("button", { name: "Show more athletes" }));
  await view.findByRole("article", { name: "DEE" });
  assert.equal(view.getAllByRole("article").length, 2);
  assert.equal(view.queryByRole("button", { name: "Show more athletes" }), null);
  rtl.cleanup();
});

test("an empty or failed list says so plainly", async () => {
  const empty = await open(me, "/gamers?section=gladiators", (url) =>
    url.includes("/arena/athletes") ? { items: [], nextCursor: null } : undefined,
  );
  await empty.view.findByText("No athletes here yet. Show yourself to be the first.");
  empty.rtl.fireEvent.click(empty.view.getByRole("switch", { name: /Show me to athletes/ }));
  await empty.view.findByText("You are the first one here.");
  empty.rtl.cleanup();

  let broken = true;
  const failed = await open(me, "/gamers?section=gladiators", (url) => {
    if (broken && url.includes("/arena/athletes")) throw new Error("offline");
    return undefined;
  });
  const again = await failed.view.findByRole("button", { name: "Try again" });
  broken = false;
  failed.rtl.fireEvent.click(again);
  await failed.view.findByRole("article", { name: "BO" });
  failed.rtl.cleanup();
});

test("the invited athlete can keep a public challenge between the two", async () => {
  const challenge = {
    id: "c1",
    sport: "GYM_FITNESS",
    ruleSet: "PULL_UPS_V1",
    amount: null,
    startsAt: null,
    place: null,
    status: "PENDING",
    visibility: "PUBLIC",
    viewerRole: "CHALLENGED",
    challenger: { ...person("bo", []), enrolled: true },
    challenged: { ...person("ana", []), enrolled: true },
    resultProposals: [],
    createdAt: "2030-01-01T00:00:00.000Z",
    expiresAt: "2030-01-08T00:00:00.000Z",
    respondedAt: null,
    cancelledAt: null,
  };
  const { view, rtl, calls } = await open(me, "/gamers?section=challengers", (url) =>
    url.endsWith("/accept")
      ? { ...challenge, status: "ACCEPTED", visibility: "PRIVATE" }
      : url.endsWith("/challenges")
        ? { items: [challenge], nextCursor: null }
        : undefined,
  );
  await view.findByRole("button", { name: "Accept" });
  view.getByText("BO wants everyone to see this one. You can keep it between you.");
  rtl.fireEvent.click(view.getByRole("button", { name: "Accept, only us" }));
  await rtl.waitFor(() =>
    assert.deepEqual(calls.find((call) => call.url.endsWith("/accept"))?.body, {
      visibility: "PRIVATE",
    }),
  );
  rtl.cleanup();
});
