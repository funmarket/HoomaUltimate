import assert from "node:assert/strict";
import test from "node:test";
import { openArena } from "./helpers/arena-page";

const athlete = (username: string, displayName: string) => ({
  userId: username,
  username,
  displayName,
  photoUrl: null,
  nickname: null,
  enrolled: true,
});
const me = {
  id: "ana",
  presentation: { username: "ana", displayName: "Ana", photoUrl: null, bio: null },
} as never;

const post = (change: Record<string, unknown> = {}) => ({
  id: "o1",
  audience: "EVERYONE",
  ruleSet: "RUN_V1",
  amount: 5000,
  title: null,
  decidedBy: "ATHLETES",
  visibility: "PUBLIC",
  startsAt: "2030-01-01T18:00:00.000Z",
  challenger: athlete("bo", "Bo"),
  open: true,
  expiresAt: "2099-01-01T00:00:00.000Z",
  ...change,
});
const view_ = (change: Record<string, unknown> = {}) => ({
  ...post(),
  role: null,
  place: null,
  takers: [],
  challengeId: null,
  ...change,
});
const rank = (username: string, displayName: string) => ({
  ...athlete(username, displayName),
  sports: ["RUNNING"],
  wins: 3,
  losses: 1,
  draws: 0,
});

type Sent = { readonly url: string; readonly method: string; readonly body: unknown };

async function open(
  viewer: typeof me | null,
  address: string,
  world: {
    readonly one?: unknown;
    readonly listed?: unknown[];
    readonly posted?: unknown[];
    readonly answer?: (sent: Sent) => unknown;
  },
) {
  const sent: Sent[] = [];
  const page = await openArena(viewer, address, (url, init) => {
    if (init?.method) {
      const one = {
        url,
        method: init.method,
        body: init.body ? JSON.parse(String(init.body)) : null,
      };
      sent.push(one);
      return world.answer?.(one) ?? {};
    }
    if (url.includes("/public/v1/arena/open/")) return world.one;
    if (url.includes("/public/v1/arena/open"))
      return { items: world.listed ?? [], nextCursor: null };
    if (url.includes("/public/")) return { items: [], nextCursor: null };
    if (url.endsWith("/arena/open")) return { posted: world.posted ?? [], takenIds: [] };
    if (url.includes("/arena/open/")) return world.one;
    // Signed in, and not in Arena yet.
    if (url.endsWith("/enrollment")) return { enrolled: false, nickname: null, sports: [] };
    if (url.endsWith("/challenges")) return { items: [], nextCursor: null };
    return {};
  });
  const tap = async (name: string | RegExp) =>
    page.rtl.fireEvent.click(await page.view.findByRole("button", { name }));
  return { ...page, sent, tap };
}

test("the fight card shows open challenges, and one tap says I'm in", async () => {
  const { view, rtl, sent, tap } = await open(me, "/arena/challenges", {
    listed: [post()],
    answer: () => view_({ role: "TAKER" }),
  });
  await view.findByRole("heading", { name: "Open challenges" });
  await tap("I'M IN");
  await view.findByText("You're in. Bo chooses who to fight.");
  assert.deepEqual(
    sent.map(({ url, method }) => [method, url]),
    [["POST", "/api/v1/arena/open/o1/take"]],
  );
  rtl.cleanup();
});

test("the owner of a post chooses who to fight", async () => {
  const { view, rtl, sent, tap, path } = await open(me, "/arena/open/o1", {
    one: view_({
      challenger: athlete("ana", "Ana"),
      role: "OWNER",
      takers: [rank("bo", "Bo"), rank("cy", "Cy")],
    }),
    answer: () => ({ id: "c9" }),
  });
  await view.findByRole("dialog", { name: "Your open challenge" });
  await view.findByText("2 want this. Choose one.");
  assert.equal(view.getAllByText("Run · 3-1").length, 2);
  await tap("Fight Cy");
  await rtl.waitFor(() => assert.equal(path(), "/arena/challenges/c9"));
  assert.deepEqual(sent[0]?.body, { username: "cy" });
  rtl.cleanup();
});

test("a friend link greets a guest, and ACCEPT brings them back here after signing in", async () => {
  const { view, rtl } = await open(null, "/arena/open/o1", {
    one: post({ audience: "LINK", visibility: "PRIVATE" }),
  });
  await view.findByRole("dialog", { name: "Bo challenged you" });
  assert.equal(
    view.getByRole("link", { name: "ACCEPT" }).getAttribute("href"),
    "/signin?returnTo=%2Farena%2Fopen%2Fo1",
  );
  view.getByText(
    "New here? You make your account, then come straight back to this challenge and accept it.",
  );
  view.getByRole("button", { name: "Not now" });
  rtl.cleanup();
});

test("a friend who has not joined Arena joins and is then the opponent", async () => {
  let joined = false;
  const { view, rtl, sent, tap, path } = await open(me, "/arena/open/o1", {
    one: view_({ audience: "LINK" }),
    answer: ({ url }) => {
      if (url.endsWith("/enrollment")) {
        joined = true;
        return { enrolled: true, nickname: null, sports: ["RUNNING"], updatedAt: null };
      }
      return joined
        ? { id: "c9" }
        : Response.json(
            { error: { code: "ARENA_ENROLLMENT_REQUIRED", message: "Join Arena first." } },
            { status: 409 },
          );
    },
  });
  await tap("ACCEPT");
  rtl.fireEvent.click(await view.findByLabelText("I certify that I'm 16 or older"));
  await tap("Join Arena");
  await view.findByText(/You are in Arena now/);
  await tap("ACCEPT");
  await rtl.waitFor(() => assert.equal(path(), "/arena/challenges/c9"));
  assert.deepEqual(sent.at(-1)?.body, { visibility: "PUBLIC" });
  rtl.cleanup();
});

test("My challenges lists what the member posted, with who wants it", async () => {
  const { view, rtl } = await open(me, "/arena/challenges/mine", {
    posted: [{ ...post({ challenger: athlete("ana", "Ana") }), takerCount: 2 }],
  });
  await view.findByText("Run · 5 km · 2 want your challenge");
  assert.equal(
    view.getByRole("link", { name: "Choose: Anyone, Run · 5 km" }).getAttribute("href"),
    "/arena/open/o1",
  );
  await view.findByLabelText("1 waiting for you");
  rtl.cleanup();
});

test("sharing a challenge offers every way out, each with its link", async () => {
  const { view, rtl, tap } = await open(me, "/arena/challenges", { listed: [post()] });
  await tap("Share: Bo, Run · 5 km");
  await view.findByText("The picture and the link go together.");
  const link = encodeURIComponent(`${window.location.origin}/arena/open/o1`);
  for (const name of ["WhatsApp", "Facebook", "X", "Telegram"])
    assert.ok(view.getByRole("link", { name }).getAttribute("href")!.includes(link), name);
  for (const name of ["Save picture", "Copy link", "MORE APPS"]) view.getByRole("button", { name });
  rtl.cleanup();
});
