import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import type { ArenaOwnPassport } from "@hooma/contracts/arena-passport";
import { openArena } from "./helpers/arena-page";

const me = {
  id: "u1",
  presentation: { username: "ana", displayName: "Ana", photoUrl: null, bio: null },
} as never;
const empty = {
  city: null,
  country: null,
  openToOpportunities: false,
  club: null,
  level: null,
  disciplines: [],
  languages: [],
  bestResult: null,
  personalBests: [],
  hobbies: [],
  hero: null,
  story: null,
  heightCm: null,
  weightKg: null,
};
const bo = {
  username: "bo",
  displayName: "Bo",
  photoUrl: null,
  nickname: "BO THE BRAVE",
  sports: ["RUNNING", "BOXING"],
  ...empty,
  city: "Tunis",
  openToOpportunities: true,
  club: "Carthage Runners",
  level: "COMPETITIVE",
  disciplines: ["Sprint"],
  personalBests: [{ sport: "RUNNING", result: "10.9 s" }],
  age: 27,
  heightCm: 172,
  weightKg: 61,
  // The Gladiator card they linked: what they play in Arena.
  card: {
    username: "bo",
    displayName: "Bo",
    photoUrl: null,
    nickname: "BO THE BRAVE",
    sports: ["RUNNING", "BOXING"],
  },
  highlights: [
    {
      id: "h1",
      title: "City final",
      link: "https://youtu.be/abc",
      coverUrl: "/api/public/v1/arena/pictures/x",
    },
  ],
};
const own = (change: Partial<ArenaOwnPassport["fields"]> = {}): ArenaOwnPassport => ({
  enrollment: { enrolled: true, nickname: null, sports: ["BOXING"], shown: false, updatedAt: null },
  passport: {
    username: "ana",
    displayName: "Ana",
    photoUrl: null,
    nickname: null,
    sports: ["BOXING"],
    ...empty,
    age: null,
    highlights: [],
  },
  fields: {
    ...empty,
    sports: ["BOXING"],
    published: false,
    cardLinked: false,
    birthDate: null,
    showAge: false,
    showMeasurements: false,
    ...change,
  },
  ownPhoto: false,
});
const missing = () =>
  Response.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 });

test("a visitor reads a professional Passport: no Challenge on the page, Whistle and the card below", async () => {
  const { view, rtl } = await openArena(
    me,
    "/arena/athletes/bo",
    (url) =>
      url.endsWith("/athletes/bo")
        ? bo
        : { enrolled: true, nickname: null, sports: ["BOXING"], shown: true, updatedAt: null },
    ({ username, tone }) => createElement("p", null, `Whistle window ${username} ${tone}`),
  );
  await view.findByRole("heading", { level: 1, name: "BO THE BRAVE" });
  assert.ok(!view.queryByText(/@bo/), "the header carries no username");
  assert.equal(view.getByText("Open to opportunities").textContent, "Open to opportunities· Tunis");
  assert.deepEqual(
    view.getAllByRole("button", { name: /^(Overview|Stats|Media)$/ }).map((one) => one.textContent),
    ["Overview", "Stats", "Media"],
  );
  assert.deepEqual(
    view.getAllByRole("heading", { level: 2 }).map((one) => one.textContent),
    ["Sporting profile", "Performance", "Highlights", "Additional details"],
    "About me is left out while it is empty",
  );
  const profile = view.getByRole("region", { name: "Sporting profile" });
  assert.match(profile.querySelector("dl > div")!.textContent!, /^SPORTRunning · Boxing$/);
  rtl.within(profile).getByText("Carthage Runners");
  assert.match(view.getByRole("region", { name: "Performance" }).textContent!, /Unverified/);
  const video = view.getByRole("link", { name: "City final" });
  assert.equal(video.getAttribute("rel"), "noopener noreferrer");
  assert.ok(!view.queryByRole("button", { name: /^(Edit|Add|Remove)/ }));
  assert.ok(!view.queryByRole("button", { name: /Challenge/ }));
  assert.ok(!view.queryByText(/Whistle window/), "the chat opens only on a tap");

  rtl.fireEvent.click(view.getByRole("button", { name: "Whistle: BO THE BRAVE" }));
  await view.findByText("Whistle window bo passport");

  rtl.fireEvent.click(view.getByRole("button", { name: "Gladiator Card" }));
  const card = await view.findByRole("article", { name: "BO THE BRAVE, Gladiator card" });
  assert.ok(!rtl.within(card).queryByRole("link"), "already on this Passport");
  rtl.fireEvent.click(rtl.within(card).getByRole("button", { name: "Duel BO THE BRAVE" }));
  assert.ok(
    !view.queryByRole("article", { name: "BO THE BRAVE, Gladiator card" }),
    "one window at a time",
  );
  await view.findByRole("heading", { name: "Challenge BO THE BRAVE" });
  view.getByRole("combobox", { name: "What's the challenge?" });
  rtl.cleanup();
});

test("a story reads as a quote, hobbies and the hero as tags", async () => {
  const told = { ...bo, hobbies: ["Chess", "Sea"], hero: "Ons Jabeur", story: "I run at dawn." };
  const { view, rtl } = await openArena(null, "/arena/athletes/bo", () => told);
  const about = await view.findByRole("region", { name: "About me" });
  assert.equal(about.querySelector("blockquote")?.textContent, "I run at dawn.");
  assert.deepEqual(
    [...about.querySelectorAll(".passport__chips > li")].map((one) => one.textContent),
    ["Chess", "Sea", "Ons Jabeur"],
  );
  rtl.cleanup();
});

test("a Passport that is hidden or gone says so without saying which", async () => {
  const { view, rtl } = await openArena(null, "/arena/athletes/zed", missing);
  await view.findByRole("heading", { name: "Athlete not found" });
  view.getByText("This athlete has no published Passport.");
  view.getByRole("button", { name: "Go back" });
  rtl.cleanup();
});

test("a guest signs in and comes back to the same Passport", async () => {
  const { view, rtl } = await openArena(null, "/arena/athletes/bo", () => bo);
  rtl.fireEvent.click(await view.findByRole("button", { name: "Gladiator Card" }));
  const card = await view.findByRole("article", { name: "BO THE BRAVE, Gladiator card" });
  const link = rtl.within(card).getByRole("link", { name: "Duel BO THE BRAVE" });
  assert.equal(
    decodeURIComponent(link.getAttribute("href") ?? ""),
    "/signin?returnTo=/arena/athletes/bo?challenge=bo",
  );
  rtl.cleanup();
});

test("your own Passport is edited part by part, and publishing it is off until you say", async () => {
  const sent: { url: string; body: unknown }[] = [];
  let current = own({ birthDate: "2015-01-01", showAge: true });
  const { view, rtl } = await openArena(me, "/arena/athletes/ANA", (url, init) => {
    if (init?.method && init.method !== "GET") {
      const body = init.body ? JSON.parse(String(init.body)) : null;
      sent.push({ url, body });
      current = { ...current, fields: { ...current.fields, ...body } };
    }
    return current;
  });
  await view.findByRole("button", { name: "EDIT PASSPORT" });
  assert.ok(!view.queryByRole("button", { name: /^Challenge/ }), "never yourself");
  assert.ok(!view.queryByRole("button", { name: "Share this Passport" }));
  view.getByText(/Under 18\? Everyone who sees your Passport/);
  const publish = view.getByRole<HTMLInputElement>("switch", { name: /Publish my Athlete/ });
  const link = view.getByRole<HTMLInputElement>("switch", { name: /Link it from my Gladiator/ });
  assert.equal(publish.checked, false);
  assert.equal(link.disabled, true, "nothing to link until the Passport is published");
  assert.ok(!view.queryByRole("button", { name: "Gladiator Card" }));

  rtl.fireEvent.click(view.getByRole("button", { name: "Add Hobbies" }));
  assert.ok(
    (await view.findByLabelText(/^Hobbies/)).closest('[data-tone="passport"]'),
    "the edit screens wear the Passport",
  );
  const hobbies = await view.findByLabelText(/^Hobbies/);
  rtl.fireEvent.change(hobbies, { target: { value: "a,b,c,d,e,f,g,h,i" } });
  rtl.fireEvent.click(view.getByRole("button", { name: "Save" }));
  await view.findByText("Give at most 8 hobbies, each up to 40 letters.");
  assert.deepEqual(sent, [], "nothing typed is lost or sent half right");
  rtl.fireEvent.change(hobbies, { target: { value: "Chess، Sea, " } });
  rtl.fireEvent.click(view.getByRole("button", { name: "Save" }));
  await view.findByText("Your Passport is saved.");
  assert.deepEqual(sent, [
    { url: "/api/v1/arena/passport", body: { hobbies: ["Chess", "Sea"], hero: "", story: "" } },
  ]);

  rtl.fireEvent.click(view.getByRole("switch", { name: /Publish my Athlete/ }));
  await view.findByText("Your Passport is published.");
  assert.deepEqual(sent.at(-1)?.body, { published: true });
  view.getByRole("button", { name: "Share this Passport" });
  rtl.fireEvent.click(view.getByRole("switch", { name: /Link it from my Gladiator/ }));
  await view.findByText("Your card is linked.");
  assert.deepEqual(sent.at(-1)?.body, { cardLinked: true });
  rtl.cleanup();
});

test("an athlete who is not in Arena has a Passport, and is offered Arena", async () => {
  const { view, rtl } = await openArena(me, "/arena/athletes/ana", () => ({
    ...own(),
    enrollment: { enrolled: false, nickname: null, sports: [], shown: false, updatedAt: null },
  }));
  await view.findByRole("button", { name: "EDIT PASSPORT" });
  view.getByRole("switch", { name: /Publish my Athlete/ });
  view.getByRole("button", { name: "Join Arena" });
  assert.ok(!view.queryByRole("switch", { name: /Show me in Arena/ }));
  rtl.cleanup();
});

test("a Passport with no linked card offers no Gladiator card", async () => {
  const { view, rtl } = await openArena(null, "/arena/athletes/bo", () => ({ ...bo, card: null }));
  await view.findByRole("heading", { level: 1, name: "BO THE BRAVE" });
  assert.ok(!view.queryByRole("button", { name: "Gladiator Card" }));
  rtl.cleanup();
});
