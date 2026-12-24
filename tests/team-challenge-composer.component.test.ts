import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom.js";

async function openComposer(ready: boolean) {
  const urls: string[] = [];
  const { React, rtl } = await openFlowDom((url) => {
    urls.push(url);
    return url.includes("/challenge-readiness")
      ? {
          own: { ready, reasons: ready ? [] : ["NO_PUBLISHED_LINEUP"] },
          opponent: { ready },
        }
      : [];
  });
  const frontend = await import("../packages/frontend/src/context.js");
  const { TeamChallengeComposer } =
    await import("../packages/frontend/src/teams/TeamChallengeComposer.js");
  const sent: unknown[] = [];
  const events: string[] = [];
  const view = rtl.render(
    React.createElement(
      frontend.HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(TeamChallengeComposer, {
        api: { createChallenge: async (input: unknown) => void sent.push(input) } as never,
        open: true,
        onClose: () => events.push("closed"),
        onSent: () => events.push("sent"),
        initialTeamId: "t-a",
        managedTeams: [{ id: "t-a", name: "Alpha" }] as never,
        opponents: [
          { id: "t-a", name: "Alpha" },
          { id: "t-b", name: "Beta United" },
        ],
        initialOpponentTeamId: "t-b",
        pitches: [],
      }),
    ),
  );
  return { view, rtl, urls, sent, events };
}

test("composer offers every format, shows only own reasons, and blocks an unready Challenge", async () => {
  const { view, rtl, urls } = await openComposer(false);
  assert.deepEqual(
    [...view.container.querySelectorAll("input[name=format] ~ span")].map((x) => x.textContent),
    ["5 v 5", "6 v 6", "7 v 7", "8 v 8", "9 v 9", "10 v 10", "11 v 11"],
  );
  // The warning is on the first screen already.
  await rtl.waitFor(() =>
    assert.match(view.getByRole("alert").textContent!, /Publish a lineup for this format first\./),
  );
  assert.match(view.getByRole("alert").textContent!, /opponent Team is not match-ready/);
  assert.ok(urls.some((url) => url.includes("opponentTeamId=t-b&format=FIVE_V_FIVE")));
  // The challenger is never its own opponent.
  const opponents = view.container.querySelector<HTMLSelectElement>("[name=challengedTeamId]")!;
  assert.deepEqual(
    [...opponents.options].map((option) => option.value),
    ["", "t-b"],
  );
  rtl.fireEvent.click(view.getByRole("button", { name: "Ready to send?" }));
  const submit = view.container.querySelector<HTMLButtonElement>("button[type=submit]")!;
  assert.ok(submit.disabled);
  rtl.cleanup();
});

test("a Challenge can leave the place and time for later and keeps its other answers", async () => {
  const { view, rtl, sent, events } = await openComposer(true);
  const { click, change } = rtl.fireEvent;
  click(view.getByRole("button", { name: "Decide later" }));
  assert.ok(view.getByRole("heading", { name: "When does it start?" }));
  // A chosen time is dropped again by deciding later.
  click(view.getByRole("button", { name: "20:00" }));
  click(view.getByRole("button", { name: "Decide later" }));
  click(view.container.querySelector("input[value=SEVEN_V_SEVEN]")!);
  click(view.getByRole("button", { name: "Next" }));
  change(view.getByRole("textbox", { name: "Message (optional)" }), {
    target: { value: "  Friendly?  " },
  });
  assert.match(
    view.container.querySelector(".play-summary")!.textContent!,
    /Beta United - 7 v 7 - Time later - Location later/,
  );
  await rtl.waitFor(() =>
    assert.ok(!view.container.querySelector<HTMLButtonElement>("button[type=submit]")!.disabled),
  );
  rtl.fireEvent.submit(view.container.querySelector("form")!);
  await rtl.waitFor(() => assert.deepEqual(events, ["sent"]));
  assert.deepEqual(sent, [
    {
      challengerTeamId: "t-a",
      challengedTeamId: "t-b",
      format: "SEVEN_V_SEVEN",
      message: "Friendly?",
      proposedAt: null,
      proposedEndsAt: null,
      placeId: null,
      venueName: null,
      address: null,
    },
  ]);
  rtl.cleanup();
});

test("a Challenge accepts an address without a location name", async () => {
  const { teamChallengeCreateSchema } = await import("@hooma/contracts");
  const input = {
    challengerTeamId: "a",
    challengedTeamId: "b",
    format: "FIVE_V_FIVE",
    address: "19 Rue du Stade",
  };
  assert.ok(teamChallengeCreateSchema.safeParse(input).success);
  assert.ok(!teamChallengeCreateSchema.safeParse({ ...input, placeId: "p" }).success);
});
