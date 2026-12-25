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
  fields: { ...empty, birthDate: null, showAge: false, showMeasurements: false, ...change },
  ownPhoto: false,
});
const missing = () =>
  Response.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 });

test("a visitor reads a Passport in the approved order and can write or challenge", async () => {
  const { view, rtl } = await openArena(
    me,
    "/arena/athletes/bo",
    (url) =>
      url.endsWith("/athletes/bo")
        ? bo
        : { enrolled: true, nickname: null, sports: ["BOXING"], shown: true, updatedAt: null },
    ({ username }) => createElement("p", null, `Whistle window ${username}`),
  );
  await view.findByRole("heading", { level: 1, name: "BO THE BRAVE" });
  view.getByText("@bo · Tunis");
  view.getByText("Open to opportunities");
  assert.deepEqual(
    view.getAllByRole("heading", { level: 2 }).map((one) => one.textContent),
    ["Sporting profile", "Performance", "Highlights", "Additional details"],
    "About me is left out while it is empty",
  );
  const profile = view.getByRole("region", { name: "Sporting profile" });
  assert.match(profile.querySelector("dl > div")!.textContent!, /^SPORTRunning · Boxing$/);
  rtl.within(profile).getByText("Carthage Runners");
  assert.match(view.getByRole("region", { name: "Performance" }).textContent!, /Self-reported/);
  const video = view.getByRole("link", { name: "City final" });
  assert.equal(video.getAttribute("rel"), "noopener noreferrer");
  assert.equal(view.queryByRole("button", { name: /^(Edit|Add|Remove)/ }), null);
  assert.equal(view.queryByRole("navigation", { name: "Arena sections" }), null);

  rtl.fireEvent.click(view.getByRole("button", { name: "Contact athlete: BO THE BRAVE" }));
  await view.findByText("Whistle window bo");
  rtl.fireEvent.click(view.getByRole("button", { name: "Challenge: BO THE BRAVE" }));
  const boxing = await view.findByLabelText<HTMLInputElement>("Boxing match");
  assert.equal(boxing.checked, true, "a sport you share comes first");
  rtl.cleanup();
});

test("a Passport that is hidden or gone says so without saying which", async () => {
  const { view, rtl } = await openArena(null, "/arena/athletes/zed", missing);
  await view.findByRole("heading", { name: "Athlete not found" });
  view.getByText("This athlete is not in Arena, or keeps their Passport to themselves.");
  view.getByRole("button", { name: "Go back" });
  rtl.cleanup();
});

test("a guest signs in and comes back to the same Passport", async () => {
  const { view, rtl } = await openArena(null, "/arena/athletes/bo", () => bo);
  const link = await view.findByRole("link", { name: "Challenge: BO THE BRAVE" });
  assert.equal(
    decodeURIComponent(link.getAttribute("href") ?? ""),
    "/signin?returnTo=/arena/athletes/bo?challenge=bo",
  );
  rtl.cleanup();
});

test("your own Passport is edited part by part, and showing yourself is off until you say", async () => {
  const sent: { url: string; body: unknown }[] = [];
  let current = own({ birthDate: "2015-01-01", showAge: true });
  const { view, rtl } = await openArena(me, "/arena/athletes/ANA", (url, init) => {
    if (init?.method && init.method !== "GET")
      sent.push({ url, body: init.body ? JSON.parse(String(init.body)) : null });
    if (url.endsWith("/shown"))
      current = { ...current, enrollment: { ...current.enrollment, shown: true } };
    return current;
  });
  await view.findByRole("button", { name: "EDIT PASSPORT" });
  assert.equal(view.queryByRole("button", { name: /^Challenge/ }), null, "never yourself");
  assert.equal(view.queryByRole("button", { name: "Share this Passport" }), null);
  view.getByText(/Under 18\? Everyone who sees your Passport/);
  const show = view.getByRole<HTMLInputElement>("switch", { name: /Show me to athletes/ });
  assert.equal(show.checked, false);

  rtl.fireEvent.click(view.getByRole("button", { name: "Add Hobbies" }));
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

  rtl.fireEvent.click(view.getByRole("switch", { name: /Show me to athletes/ }));
  await view.findByText("Everyone can see you now.");
  assert.deepEqual(sent.at(-1)?.body, { shown: true });
  view.getByRole("button", { name: "Share this Passport" });
  rtl.cleanup();
});

test("someone who has not joined is asked for their sports first", async () => {
  const { view, rtl } = await openArena(me, "/arena/athletes/ana", () => ({
    ...own(),
    enrollment: { enrolled: false, nickname: null, sports: [], shown: false, updatedAt: null },
  }));
  await view.findByRole("heading", { name: "Join Arena" });
  view.getByRole("button", { name: "Choose my sports" });
  rtl.cleanup();
});
