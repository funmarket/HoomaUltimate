import assert from "node:assert/strict";
import test from "node:test";
import { openArena } from "./helpers/arena-page";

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
  decidedBy: "ATHLETES",
  startsAt: "2030-01-01T18:00:00.000Z",
  state: seconds ? "COMPLETED" : "ACCEPTED",
  challenger: person(one),
  challenged: person(other),
  resolution: seconds ? "MATCHED_REPORTS" : null,
  winner: seconds ? "CHALLENGER" : null,
  tally: null,
  result: seconds ? { challengerScore: seconds[0], challengedScore: seconds[1] } : null,
});
const own = {
  id: "own",
  sport: "RUNNING",
  ruleSet: "RUN_V1",
  amount: 5000,
  decidedBy: "ATHLETES",
  settle: null,
  viewerStream: null,
  resolution: null,
  winner: null,
  tally: null,
  startsAt: "2030-01-01T18:00:00.000Z",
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
  const page = await openArena(viewer, address, (url) => {
    asked.push(url);
    const special = respond(url);
    if (special !== undefined) return special;
    if (url.includes("/public/v1/arena/open")) return { items: [], nextCursor: null };
    if (url.endsWith("/arena/open")) return { posted: [], takenIds: [] };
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
  return { ...page, asked };
}

const answer = (items: unknown[]) => ({ items, nextCursor: null });

/** Where the share sheet's WhatsApp link leads. */
/** The fight card shows one part at a time. */
async function show({ view, rtl }: Awaited<ReturnType<typeof open>>, part: string) {
  rtl.fireEvent.click(await view.findByRole("button", { name: part }));
}

async function sharedPath(page: Awaited<ReturnType<typeof open>>, name = "Share", region?: string) {
  const { view, rtl } = page;
  const within = region ? rtl.within(await view.findByRole("region", { name: region })) : view;
  rtl.fireEvent.click(await within.findByRole("button", { name }));
  const link = await view.findByRole<HTMLAnchorElement>("link", { name: "WhatsApp" });
  view.getByRole("button", { name: "Copy link" });
  view.getByRole("button", { name: "Save picture" });
  return decodeURIComponent(link.href);
}

for (const [where, item, path] of [
  ["coming up", card("c1", "ana", "bo"), "/arena/challenges"],
  ["coming up live", { ...card("c2", "ana", "bo"), decidedBy: "CROWD" }, "/arena/live/c2"],
  ["decided", card("c3", "cy", "dee", [1200, 1300]), "/arena/challenges/results"],
] as const)
  test(`a public challenge ${where} is shared with where to see it`, async () => {
    const over = item.state === "COMPLETED";
    const page = await open(
      null,
      over ? "/arena/challenges/results" : "/arena/challenges",
      (url) => (url.includes(`state=${item.state}`) ? answer([item]) : undefined),
    );
    if (!over) await show(page, "Coming up");
    assert.ok((await sharedPath(page)).endsWith(path));
    page.rtl.cleanup();
  });

test("who is live on the fight card is shared with their live page", async () => {
  const page = await open(null, "/arena/challenges", (url) =>
    url.endsWith("/public/v1/arena/live")
      ? { items: [{ ...card("on", "eve", "flo"), voting: true }] }
      : undefined,
  );
  await show(page, "Tonight's events");
  assert.ok((await sharedPath(page, "Share", "Tonight's events")).endsWith("/arena/live/on"));
  page.rtl.cleanup();
});

const score = (by: string) => ({
  revision: 1,
  submittedByRole: by,
  challengerScore: 1200,
  challengedScore: 1300,
  status: "PENDING",
  createdAt: "2030-01-03T00:00:00.000Z",
});

for (const [stage, changes, word] of [
  ["sent", { status: "PENDING", respondedAt: null }, "Share"],
  ["agreed", {}, "Share"],
  [
    "waiting for the other score",
    { status: "RESULT_PENDING", resultProposals: [score("CHALLENGER")] },
    "Remind",
  ],
  [
    "decided",
    { status: "COMPLETED", resolution: "MATCHED_REPORTS", winner: "CHALLENGER" },
    "Share",
  ],
] as const)
  test(`a member can send on a challenge that is ${stage}`, async () => {
    const mine = { ...own, ...changes };
    const page = await open(me, "/arena/challenges/own", (url) => {
      if (url.endsWith("/arena/challenges/own")) return mine;
      return url.endsWith("/arena/challenges") ? answer([mine]) : undefined;
    });
    assert.ok((await sharedPath(page, word)).includes("/arena/challenges"));
    page.rtl.cleanup();
  });
