import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { ATHLETES_SPORTS } from "@hooma/contracts/athletes";
import { openArena } from "./helpers/arena-page";

const tomorrowAt = (hour: number) => {
  const time = new Date();
  time.setDate(time.getDate() + 1);
  time.setHours(hour, 0, 0, 0);
  return time.toISOString();
};

const person = (username: string, sports: string[]) => ({
  cardOpen: true,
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
  const page = await openArena(
    viewer,
    address,
    (url, init) => {
      calls.push({
        url,
        method: init?.method ?? "GET",
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      const special = respond(url);
      if (special !== undefined) return special;
      if (url.includes("/arena/enrollment"))
        return {
          enrolled: true,
          nickname: null,
          sports: ["BOXING"],
          shown: false,
          updatedAt: null,
        };
      const one = /gladiators\/(\w+)$/.exec(url)?.[1];
      if (one === "bo")
        return {
          ...person("bo", ["BOXING", "RUNNING"]),
          nickname: "Bo",
          cardOpen: true,
          passportOpen: true,
        };
      if (one) return Response.json({ error: { code: "X", message: "Hidden" } }, { status: 404 });
      if (url.includes("sport=BOXING"))
        return {
          items: [{ ...person("bo", ["BOXING", "RUNNING"]), passportOpen: true }],
          nextCursor: null,
        };
      if (url.includes("/arena/athletes"))
        return {
          items: [
            person("ana", ["BOXING"]),
            { ...person("bo", ["BOXING", "RUNNING"]), passportOpen: true },
            person("cy", ["FOOTBALL"]),
          ],
          nextCursor: null,
        };
      return { items: [], nextCursor: null };
    },
    ({ username, onClose }) =>
      createElement("button", { onClick: onClose }, `Whistle window ${username}`),
  );
  return { ...page, calls };
}

test("an athlete finds another, whistles them and challenges them from their card", async () => {
  const { view, rtl, calls } = await open(me, "/arena");
  const bo = await view.findByRole("article", { name: "BO" });
  const cy = view.getByRole("article", { name: "CY" });
  await view.findByRole("article", { name: "Ana" });
  assert.equal(view.getAllByRole("article", { name: "Ana" }).length, 1, "you are there once");
  assert.equal(
    view.getByRole("link", { name: "My Passport" }).getAttribute("href"),
    "/arena/athletes/ana",
  );
  rtl.within(bo).getByText("Boxing, Run");
  rtl.fireEvent.click(rtl.within(bo).getByRole("button", { name: "Open BO's card" }));
  const opened = view.getByRole("dialog", { name: "BO" });
  rtl.within(opened).getByText("@bo");
  rtl.within(opened).getByText("BOXING · RUNNING");
  assert.ok(rtl.within(opened).queryByText("YOUR CARD") === null);
  assert.equal(
    rtl.within(opened).getByRole("link", { name: "Athlete Passport" }).getAttribute("href"),
    "/arena/athletes/bo",
  );
  rtl.fireEvent.click(rtl.within(opened).getByRole("button", { name: "Close" }));
  rtl.fireEvent.click(rtl.within(cy).getByRole("button", { name: "Open CY's card" }));
  assert.ok(
    rtl
      .within(view.getByRole("dialog", { name: "CY" }))
      .queryByRole("link", { name: "Athlete Passport" }) === null,
    "a card they did not link opens no Passport",
  );
  rtl.fireEvent.click(view.getByRole("button", { name: "Close" }));
  assert.ok(view.queryByRole("dialog") === null);
  assert.ok(
    rtl.within(cy).queryByRole("button", { name: "Duel CY" }) !== null,
    "anyone can be challenged, whatever they picked",
  );

  rtl.fireEvent.click(rtl.within(bo).getByRole("button", { name: "Whistle BO" }));
  rtl.fireEvent.click(await view.findByRole("button", { name: "Whistle window bo" }));
  assert.equal(view.queryByRole("button", { name: "Whistle window bo" }), null);

  rtl.fireEvent.change(view.getByRole("combobox", { name: "Sport" }), {
    target: { value: "BOXING" },
  });
  await rtl.waitFor(() => assert.equal(view.queryByRole("article", { name: "CY" }), null));

  rtl.fireEvent.click(view.getByRole("button", { name: "Duel BO" }));
  const what = await view.findByLabelText("What's the challenge?");
  const next = () => rtl.fireEvent.click(view.getByRole("button", { name: "Next" }));
  rtl.fireEvent.change(what, { target: { value: "RUN_V1" } });
  rtl.fireEvent.click(view.getByLabelText("5 km"));
  next();
  rtl.fireEvent.click(await view.findByLabelText("You two"));
  view.getByText("It goes on the fight card, and the result counts on the leaderboard.");
  next();
  await view.findByText(
    "Everyone who sees the challenge sees the time. Only you two see the place.",
  );
  rtl.fireEvent.click(view.getByRole("button", { name: /^Tomorrow/ }));
  rtl.fireEvent.click(view.getByRole("button", { name: "20:00" }));
  rtl.fireEvent.click(view.getByLabelText("I certify that I'm 16 or older"));
  rtl.fireEvent.click(view.getByRole("button", { name: "Send challenge" }));
  await rtl.waitFor(() =>
    assert.deepEqual(
      calls.find((call) => call.method === "POST" && call.url.endsWith("/challenges"))?.body,
      {
        username: "bo",
        over16: true,
        ruleSet: "RUN_V1",
        amount: 5000,
        title: null,
        winRule: null,
        rules: [],
        decidedBy: "ATHLETES",
        visibility: "PUBLIC",
        startsAt: tomorrowAt(20),
        place: null,
      },
    ),
  );
  rtl.cleanup();
});

test("a guest sees athletes, and signing in returns to the one they chose", async () => {
  const guest = await open(null, "/arena");
  const link = await guest.view.findByRole("link", { name: "Duel BO" });
  assert.equal(
    decodeURIComponent(link.getAttribute("href") ?? ""),
    "/signin?returnTo=/arena?challenge=bo",
  );
  assert.equal(
    guest.calls.some((call) => call.url.includes("/enrollment")),
    false,
  );
  guest.rtl.cleanup();

  const back = await open(me, "/arena?challenge=bo");
  await back.view.findByRole("dialog", { name: "New challenge" });
  // The address is cleared in a router transition, which can land after the form is drawn.
  await back.rtl.waitFor(() =>
    assert.equal(back.path(), "/arena", "opens once, not on every visit"),
  );
  back.rtl.cleanup();

  const whistle = await open(me, "/arena?whistle=bo");
  await whistle.view.findByRole("button", { name: "Whistle window bo" });
  await whistle.rtl.waitFor(() => assert.equal(whistle.path(), "/arena"));
  whistle.rtl.cleanup();
});

test("a guest who chose someone further down the list still gets the form", async () => {
  const { view, rtl } = await open(me, "/arena?challenge=zed");
  await view.findByRole("heading", { name: "Challenge @zed" });
  rtl.cleanup();
});

test("more athletes are added below, each once", async () => {
  const { view, rtl } = await open(me, "/arena", (url) =>
    url.includes("cursor=next")
      ? { items: [person("dee", ["MMA"])], nextCursor: null }
      : url.includes("/arena/athletes")
        ? { items: [person("bo", ["BOXING"])], nextCursor: "next" }
        : undefined,
  );
  rtl.fireEvent.click(await view.findByRole("button", { name: "Show more athletes" }));
  await view.findByRole("article", { name: "DEE" });
  assert.equal(view.getAllByRole("article").length, 3, "yours, and each of them once");
  assert.equal(view.queryByRole("button", { name: "Show more athletes" }), null);
  rtl.cleanup();
});

test("typing a name asks HOOMA for it, and nobody found says what to do", async () => {
  const { view, rtl, calls } = await open(me, "/arena", (url) =>
    url.includes("q=zz") ? { items: [], nextCursor: null } : undefined,
  );
  await view.findByRole("article", { name: "BO" });
  const field = view.getByRole("searchbox", { name: "Find a Gladiator" });
  rtl.fireEvent.change(field, { target: { value: " zz " } });
  await view.findByText("No Gladiator matches. Clear the search or pick All sports.");
  assert.equal(view.queryByRole("article"), null, "your own card is not a match either");
  assert.equal(calls.filter((call) => call.url.includes("q=")).length, 1);
  rtl.fireEvent.change(field, { target: { value: "" } });
  await view.findByRole("article", { name: "BO" });
  await view.findByRole("article", { name: "Ana" });
  rtl.cleanup();
});

test("the plus asks who first, and any Gladiator can be picked", async () => {
  const { view, rtl, calls } = await open(me, "/arena");
  rtl.fireEvent.click(await view.findByRole("button", { name: "New challenge" }));
  const sheet = rtl.within(await view.findByRole("dialog", { name: "New challenge" }));
  sheet.getByRole("heading", { name: "Who do you want to beat?" });
  sheet.getByRole("button", { name: /^Anyone/ });
  sheet.getByRole("button", { name: /^A friend outside HOOMA/ });
  assert.ok(sheet.queryByRole("button", { name: "Pick ANA" }) === null, "not yourself");
  rtl.fireEvent.click(await sheet.findByRole("button", { name: "Pick CY" }));
  await view.findByRole("heading", { name: "Challenge CY" });
  const next = () => rtl.fireEvent.click(view.getByRole("button", { name: "Next" }));
  rtl.fireEvent.change(view.getByLabelText("What's the challenge?"), {
    target: { value: "PULL_UPS_V1" },
  });
  next();
  rtl.fireEvent.click(await view.findByLabelText("You two"));
  next();
  rtl.fireEvent.click(view.getByRole("button", { name: /^Tomorrow/ }));
  rtl.fireEvent.click(view.getByRole("button", { name: "20:00" }));
  rtl.fireEvent.click(await view.findByLabelText("I certify that I'm 16 or older"));
  rtl.fireEvent.click(await view.findByRole("button", { name: "Send challenge" }));
  await rtl.waitFor(() => {
    const sent = calls.find((call) => call.method === "POST" && call.url.endsWith("/challenges"));
    const { username, ruleSet } = sent?.body as { username: string; ruleSet: string };
    assert.deepEqual([username, ruleSet], ["cy", "PULL_UPS_V1"]);
  });
  rtl.cleanup();

  const guest = await open(null, "/arena");
  const link = await guest.view.findByRole("link", { name: "New challenge" });
  assert.equal(decodeURIComponent(link.getAttribute("href") ?? ""), "/signin?returnTo=/arena");
  guest.rtl.cleanup();
});

test("an empty or failed list says so plainly", async () => {
  const empty = await open(me, "/arena", (url) =>
    url.includes("/arena/athletes") ? { items: [], nextCursor: null } : undefined,
  );
  await empty.view.findByText(
    "No athletes here yet. Show yourself from My Passport to be the first.",
  );
  empty.rtl.cleanup();

  let broken = true;
  const failed = await open(me, "/arena", (url) => {
    if (broken && url.includes("/arena/athletes")) throw new Error("offline");
    return undefined;
  });
  const again = await failed.view.findByRole("button", { name: "Try again" });
  broken = false;
  failed.rtl.fireEvent.click(again);
  await failed.view.findByRole("article", { name: "BO" });
  failed.rtl.cleanup();
});

test("every sport can be picked from one dropdown, once", async () => {
  const { view, rtl } = await open(null, "/arena");
  const field = await view.findByRole<HTMLSelectElement>("combobox", { name: "Sport" });
  const values = [...field.options].map(({ value }) => value);
  assert.deepEqual(values.sort(), ["", ...ATHLETES_SPORTS].sort());
  rtl.cleanup();
});

test("your own card opens whole too, with the way to your Passport", async () => {
  const { view, rtl } = await open(me, "/arena");
  rtl.fireEvent.click(await view.findByRole("button", { name: "Open Ana's card" }));
  const card = rtl.within(view.getByRole("dialog", { name: "Ana" }));
  card.getByText("YOUR CARD");
  assert.equal(
    card.getByRole("link", { name: "MY PASSPORT" }).getAttribute("href"),
    "/arena/athletes/ana",
  );
  assert.ok(card.queryByRole("button", { name: /Duel/ }) === null);
  rtl.cleanup();
});

test("Leaderboard shows the percentage won, and a duel with anyone but yourself", async () => {
  const row = { cardOpen: true, photoUrl: null, nickname: null, sports: ["MMA"] };
  const { view, rtl, calls } = await open(me, "/arena/ranks", (url) => {
    if (url.includes("list=new"))
      return {
        items: [
          { ...row, username: "cy", displayName: "Cy", wins: 0, losses: 0, winPercent: null },
        ],
      };
    if (url.includes("list=rising")) return { items: [] };
    if (url.includes("/ranks"))
      return {
        items: [
          { ...row, username: "bo", displayName: "Bo", wins: 3, losses: 1, winPercent: 75 },
          {
            ...row,
            username: "ana",
            displayName: "Ana",
            wins: 1,
            losses: 1,
            winPercent: 50,
          },
        ],
      };
    return undefined;
  });
  const bo = await view.findByRole("listitem", { name: "Bo" });
  assert.equal(bo.querySelector(".ranks__place")?.textContent, "1");
  rtl.within(bo).getByText(/^MMA · 75% · 3W.–.1L$/);
  assert.ok(rtl.within(bo).queryByRole("button", { name: "Duel Bo" }));
  const mine = view.getByRole("listitem", { name: "Ana" });
  assert.ok(rtl.within(mine).queryByRole("button", { name: /Duel/ }) === null);
  rtl.fireEvent.click(rtl.within(bo).getByRole("button", { name: "Open Bo's card" }));
  const card = rtl.within(view.getByRole("dialog", { name: "Bo" }));
  rtl.fireEvent.click(card.getByRole("button", { name: "Duel Bo" }));
  assert.ok(view.queryByRole("dialog", { name: "Bo" }) === null, "the card makes way");
  await view.findByRole("heading", { name: "Challenge Bo" });
  rtl.fireEvent.click(view.getByRole("button", { name: "Back" }));
  rtl.fireEvent.click(view.getByRole("button", { name: "Rising" }));
  await view.findByText("No confirmed public wins in the last 30 days.");
  rtl.fireEvent.click(view.getByRole("button", { name: "New" }));
  const cy = await view.findByRole("listitem", { name: "Cy" });
  rtl.within(cy).getByText("MMA · No result yet");
  assert.equal(calls.filter((call) => call.url.includes("/ranks")).length, 3);
  rtl.cleanup();
});

test("a tap on a Gladiator's name opens their card, on the wall and on the leaderboard", async () => {
  const wall = await open(me, "/arena");
  const bo = await wall.view.findByRole("article", { name: "BO" });
  wall.rtl.fireEvent.click(wall.rtl.within(bo).getByRole("button", { name: "BO" }));
  await wall.view.findByRole("dialog", { name: "BO" });
  wall.rtl.cleanup();

  const ranks = await open(me, "/arena/ranks", (url) =>
    url.includes("/ranks")
      ? { items: [{ ...person("bo", ["BOXING"]), wins: 1, losses: 0, draws: 0, winPercent: 100 }] }
      : undefined,
  );
  const row = await ranks.view.findByRole("listitem", { name: "BO" });
  ranks.rtl.fireEvent.click(ranks.rtl.within(row).getByText("BO", { selector: "b" }));
  await ranks.view.findByRole("dialog", { name: "BO" });
  ranks.rtl.cleanup();
});
