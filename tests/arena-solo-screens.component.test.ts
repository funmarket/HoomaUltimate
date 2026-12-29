import assert from "node:assert/strict";
import test from "node:test";
import { openArena } from "./helpers/arena-page";

const athlete = (username: string) => ({
  cardOpen: true,
  username,
  displayName: username.toUpperCase(),
  photoUrl: null,
  nickname: null,
  enrolled: true,
});
const me = {
  id: "u1",
  presentation: { username: "ana", displayName: "Ana", photoUrl: null, bio: null },
} as never;
const summary = (id: string, who: string, kind: string, name: string) => ({
  id,
  kind,
  name,
  athlete: athlete(who),
  startedAt: "2030-01-01T10:00:00.000Z",
  live: true,
});
const whole = (row: ReturnType<typeof summary>) => ({
  ...row,
  stream: { provider: "YOUTUBE", ref: "dQw4w9WgXcQ" },
  circle: [],
});
const lesson = summary("s1", "ines", "LESSON", "Striking drills");
const cypher = summary("s2", "it", "JAM_CYPHER", "Friday cypher");
const mine = summary("s3", "ana", "TRAINING", "Morning hills");

type Call = { url: string; method: string; body: unknown };

async function open(viewer: typeof me | null, address: string, own: () => unknown = () => null) {
  const calls: Call[] = [];
  const page = await openArena(viewer, address, (url, init) => {
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (url.endsWith("/public/v1/arena/solo")) return { items: [lesson, cypher] };
    if (url.endsWith("/public/v1/arena/solo/s1")) return whole(lesson);
    if (url.endsWith("/public/v1/arena/live")) return { items: [] };
    if (url.endsWith("/public/v1/arena/open")) return { items: [], nextCursor: null };
    if (url.endsWith("/arena/open")) return { posted: [], takenIds: [] };
    if (url.endsWith("/arena/solo") && method === "POST") return whole(mine);
    if (url.endsWith("/public/v1/arena/solo/s3")) return whole(mine);
    if (url.endsWith("/arena/solo")) return { live: own() };
    if (url.endsWith("/circle")) return { ...whole(cypher), circle: [athlete("ana")] };
    if (url.endsWith("/arena/enrollment"))
      return { enrolled: true, nickname: null, sports: ["BOXING"], shown: false, updatedAt: null };
    return { items: [], nextCursor: null };
  });
  return { ...page, calls };
}

test("Live filters battles and training, and a training live opens", async () => {
  const { view, rtl, path } = await open(me, "/arena/live/training");
  const list = await view.findByRole("region", { name: "Training lives" });
  await rtl.within(list).findByText("Striking drills");
  rtl.within(list).getByText("INES · Lesson");
  rtl.within(list).getByText("IT · Jam Cypher · no votes");
  assert.equal(rtl.within(list).queryByText("Nobody is training live right now."), null);
  const filter = view.getByRole("navigation", { name: "What is live" });
  assert.deepEqual(
    rtl
      .within(filter)
      .getAllByRole("link")
      .map((link) => link.textContent),
    ["All", "Challenges", "Training"],
  );
  rtl.fireEvent.click(rtl.within(list).getByRole("link", { name: "Watch Striking drills" }));
  assert.equal(path(), "/arena/live/training/s1");
  const sheet = await view.findByRole("dialog", { name: "INES is live" });
  rtl.within(sheet).getByText("No votes and no result here. It doesn't change anyone's rank.");
  rtl.within(sheet).getByRole("button", { name: "DUEL" });
  rtl.within(sheet).getByRole("button", { name: "Report" });
  rtl.within(sheet).getByRole("button", { name: "Share" });
  rtl.cleanup();
});

test("a member goes solo live with what they do, a name and a link", async () => {
  const { view, rtl, calls, path } = await open(me, "/arena/live/training");
  rtl.fireEvent.click(await view.findByRole("button", { name: "GO SOLO LIVE" }));
  rtl.fireEvent.click(await view.findByLabelText("Lesson"));
  rtl.fireEvent.change(view.getByLabelText("Name"), { target: { value: "Morning hills" } });
  rtl.fireEvent.click(view.getByRole("button", { name: /^Next/ }));
  rtl.fireEvent.change(view.getByLabelText("Your live link"), {
    target: { value: "https://youtu.be/dQw4w9WgXcQ" },
  });
  rtl.fireEvent.click(view.getByRole("button", { name: "I'm live" }));
  await rtl.waitFor(() => assert.equal(path(), "/arena/live/training/s3"));
  assert.deepEqual(calls.find((call) => call.method === "POST")?.body, {
    kind: "LESSON",
    name: "Morning hills",
    link: "https://youtu.be/dQw4w9WgXcQ",
  });
  rtl.cleanup();
});

test("your own live is finished from its page", async () => {
  const { view, rtl, calls } = await open(me, "/arena/live/training/s3", () => whole(mine));
  const sheet = await view.findByRole("dialog", { name: "You are live" });
  assert.equal(rtl.within(sheet).queryByRole("button", { name: "DUEL" }), null);
  rtl.fireEvent.click(rtl.within(sheet).getByRole("button", { name: "I'M FINISHED" }));
  await rtl.waitFor(() =>
    assert.ok(calls.some((call) => call.url.endsWith("/arena/solo/s3/finish"))),
  );
  rtl.cleanup();
});

test("a Jam Cypher is joined from the list", async () => {
  const { view, rtl, calls } = await open(me, "/arena/live/training");
  rtl.fireEvent.click(await view.findByRole("button", { name: "Join Friday cypher" }));
  await rtl.waitFor(() =>
    assert.ok(calls.some((call) => call.method === "PUT" && call.url.endsWith("/s2/circle"))),
  );
  rtl.cleanup();
});

test("Train carries the Live block beneath it, for a guest a way to sign in", async () => {
  const { view, rtl } = await open(null, "/arena/training");
  const block = await view.findByRole("region", { name: "Live" });
  rtl.within(block).getByText("Share your live");
  rtl
    .within(block)
    .getByText("Train, teach or give advice. Paste your YouTube, Twitch or Kick link.");
  rtl.within(block).getByText("Everyone can watch it in LIVE.");
  assert.match(
    rtl.within(block).getByRole("link", { name: "GO SOLO LIVE" }).getAttribute("href")!,
    /^\/signin/,
  );
  assert.equal(
    rtl.within(block).getByRole("link", { name: "See who is training live" }).getAttribute("href"),
    "/arena/live/training",
  );
  rtl.cleanup();
});
