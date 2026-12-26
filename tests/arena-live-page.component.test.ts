import assert from "node:assert/strict";
import test from "node:test";
import { openArena } from "./helpers/arena-page";

const athlete = (username: string, displayName: string) => ({
  username,
  displayName,
  photoUrl: null,
  nickname: null,
});
const liveAt = "2027-01-01T12:00:00.000Z";
const challenger = { role: "CHALLENGER", provider: "YOUTUBE", ref: "dQw4w9WgXcQ", liveAt };
const challenged = { role: "CHALLENGED", provider: "TWITCH", ref: "some_channel", liveAt };
const live = (streams: unknown[]) => ({
  id: "c1",
  ruleSet: "PUSH_UPS_60_SECONDS_V1",
  amount: null,
  challenger: athlete("ana", "Ana"),
  challenged: athlete("bo", "Bo"),
  streams,
});
const me = {
  id: "u1",
  presentation: { username: "ana", displayName: "Ana", photoUrl: null, bio: null },
} as never;

test("a signed-out visitor watches both athletes, each player loading only on tap", async () => {
  const { view, rtl } = await openArena(null, "/arena/live/c1", () =>
    live([challenger, challenged]),
  );
  assert.equal(document.querySelector("iframe"), null, "nothing loads by itself");
  rtl.fireEvent.click(await view.findByRole("button", { name: "Watch Ana" }));
  rtl.fireEvent.click(view.getByRole("button", { name: "Watch Bo" }));
  const sources = [...document.querySelectorAll("iframe")].map((frame) => frame.src);
  assert.match(sources[0]!, /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
  assert.match(
    sources[1]!,
    /^https:\/\/player\.twitch\.tv\/\?channel=some_channel&parent=localhost/,
  );
  assert.equal(view.queryByRole("button", { name: "I'm live" }), null);
});

test("one shared camera gives one player, and no stream gives the face-off", async () => {
  const shared = await openArena(null, "/arena/live/c1", () =>
    live([challenger, { ...challenger, role: "CHALLENGED" }]),
  );
  await shared.view.findByRole("button", { name: "Watch Ana and Bo" });
  assert.equal(shared.view.queryByRole("button", { name: "Watch Bo" }), null);
  shared.rtl.cleanup();

  const nobody = await openArena(null, "/arena/live/c1", () => live([]));
  await nobody.view.findByText("Nobody is live yet.");
  assert.ok(nobody.view.getByRole("article", { name: /Ana against Bo/ }));
});

test("an athlete pastes their link, sees it, then says they are live", async () => {
  const sent: string[] = [];
  let own: unknown = null;
  let streams: unknown[] = [];
  const { view, rtl } = await openArena(me, "/arena/live/c1", (url, init) => {
    if (url.includes("/public/")) return live(streams);
    if (init?.method) sent.push(`${init.method} ${url} ${String(init.body ?? "")}`.trim());
    if (init?.method === "PUT") own = { provider: "YOUTUBE", ref: "dQw4w9WgXcQ", liveAt: null };
    if (init?.method === "POST") {
      own = { provider: "YOUTUBE", ref: "dQw4w9WgXcQ", liveAt };
      streams = [challenger];
    }
    return { viewerRole: "CHALLENGER", stream: own };
  });
  rtl.fireEvent.change(await view.findByLabelText("Your live link"), {
    target: { value: "https://youtu.be/dQw4w9WgXcQ" },
  });
  rtl.fireEvent.click(view.getByRole("button", { name: "Save link" }));
  rtl.fireEvent.click(await view.findByRole("button", { name: "I'm live" }));
  await view.findByText("You are live.");
  assert.deepEqual(sent, [
    'PUT /api/v1/arena/challenges/c1/stream {"link":"https://youtu.be/dQw4w9WgXcQ"}',
    "POST /api/v1/arena/challenges/c1/stream/live",
  ]);
  await view.findByRole("button", { name: "Watch Ana" });
});

test("one camera for both: the second athlete joins the first one's video in one tap", async () => {
  const sent: string[] = [];
  let own: unknown = null;
  let streams: unknown[] = [{ ...challenger, role: "CHALLENGED" }];
  const { view, rtl } = await openArena(me, "/arena/live/c1", (url, init) => {
    if (url.includes("/public/")) return live(streams);
    if (init?.method) sent.push(`${init.method} ${url} ${String(init.body ?? "")}`.trim());
    if (init?.method === "POST") {
      own = { provider: "YOUTUBE", ref: "dQw4w9WgXcQ", liveAt };
      streams = [challenger, { ...challenger, role: "CHALLENGED" }];
    }
    return { viewerRole: "CHALLENGER", stream: own };
  });
  rtl.fireEvent.click(await view.findByRole("button", { name: "I'm in Bo's video too" }));
  await view.findByRole("button", { name: "Watch Ana and Bo" });
  assert.ok(view.getByRole("region", { name: "Ana and Bo" }), "one camera is labelled with both");
  assert.equal(view.queryByRole("button", { name: "I'm in Bo's video too" }), null);
  assert.deepEqual(sent, [
    'PUT /api/v1/arena/challenges/c1/stream {"link":"https://youtu.be/dQw4w9WgXcQ"}',
    "POST /api/v1/arena/challenges/c1/stream/live",
  ]);
});
