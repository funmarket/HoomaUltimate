import assert from "node:assert/strict";
import test from "node:test";
import type { ArenaChallenge } from "@hooma/contracts/arena";
import { openFlowDom } from "./helpers/flow-dom";

const athlete = (username: string, displayName: string) => ({
  userId: username,
  username,
  displayName,
  photoUrl: null,
  nickname: null,
  enrolled: true,
});

test("an athlete proposes a run on one screen, then sends how it ended", async () => {
  const posts: { url: string; body: unknown }[] = [];
  const saved = {
    id: "c1",
    sport: "RUNNING",
    ruleSet: "RUN_V1",
    amount: 5000,
    startsAt: null,
    place: "The lake",
    challenger: athlete("ana", "Ana"),
    challenged: athlete("bo", "Bo"),
    viewerRole: "CHALLENGER",
    status: "ACCEPTED",
    expiresAt: "2030-01-01T00:00:00.000Z",
    respondedAt: null,
    cancelledAt: null,
    createdAt: "2030-01-01T00:00:00.000Z",
    resultProposals: [],
  } as unknown as ArenaChallenge;
  const { React, rtl } = await openFlowDom((url, init) => {
    if (init?.method === "POST") posts.push({ url, body: JSON.parse(String(init.body)) });
    return url.endsWith("/challenges") && init?.method !== "POST"
      ? { items: [saved], nextCursor: null }
      : saved;
  });
  Object.defineProperty(globalThis, "location", { value: window.location, configurable: true });
  Object.defineProperty(globalThis, "history", { value: window.history, configurable: true });
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { ArenaChallengesPanel } =
    await import("../packages/frontend/src/arena/ArenaChallengesPanel.js");
  const view = rtl.render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "" } },
      React.createElement(ArenaChallengesPanel, { userId: "ana" }),
    ),
  );
  const tap = async (name: string | RegExp) =>
    rtl.fireEvent.click(await view.findByRole("button", { name }));
  const type = async (label: string | RegExp, value: string) =>
    rtl.fireEvent.change(await view.findByLabelText(label), { target: { value } });

  await view.findByText("Run · 5 km");
  await tap(/^Run/);
  assert.equal(view.queryByRole("button", { name: "Next" }), null, "one screen, no steps");
  await tap("Bo");
  assert.equal((view.getByLabelText("Who do you challenge?") as HTMLInputElement).value, "bo");
  rtl.fireEvent.click(await view.findByLabelText("5 km"));
  rtl.fireEvent.click(await view.findByLabelText("Pick now"));
  await tap(/^Tomorrow/);
  await tap("20:00");
  await type(/^Place/, "The lake");
  await tap("Send challenge");
  await view.findByText("Challenge sent to @bo.");
  const eight = new Date();
  eight.setDate(eight.getDate() + 1);
  eight.setHours(20, 0, 0, 0);
  assert.deepEqual(posts[0]?.body, {
    username: "bo",
    ruleSet: "RUN_V1",
    amount: 5000,
    startsAt: eight.toISOString(),
    place: "The lake",
  });

  await tap("Enter the result");
  await type("Ana, minutes", "25");
  await type("Ana, seconds", "0");
  await type("Bo, minutes", "26");
  await type("Bo, seconds", "40");
  await tap("Send result");
  await view.findByText("Result sent. The other athlete must confirm it.");
  assert.deepEqual(posts[1]?.body, { challengerScore: 1500, challengedScore: 1600 });
  rtl.cleanup();
});
