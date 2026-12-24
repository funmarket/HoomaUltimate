import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom.js";

test("Create tournament sends every answer and clamps a League to 16 teams", async () => {
  const bodies: Record<string, unknown>[] = [];
  const { React, rtl } = await openFlowDom((url, init) => {
    if (init?.method === "POST") bodies.push(JSON.parse(String(init.body)));
    return url.includes("/communities") ? { items: [], nextCursor: null } : [];
  });
  const { MemoryRouter } = await import("react-router-dom");
  const frontend = await import("../packages/frontend/src/context.js");
  const { CreateTournamentFlow } =
    await import("../packages/frontend/src/tournaments/CreateTournamentFlow.js");
  let closed = 0;
  const view = rtl.render(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(
        frontend.HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(CreateTournamentFlow, { open: true, onClose: () => closed++ }),
      ),
    ),
  );
  const { click, change, submit } = rtl.fireEvent;
  const next = () => click(view.getByRole("button", { name: "Next" }));
  click(view.getByRole("button", { name: "Back" }));
  assert.equal(closed, 1);
  click(view.getByRole("button", { name: "Decide later" }));
  change(view.getByRole("textbox", { name: "Name" }), { target: { value: " Houma Cup " } });
  await rtl.waitFor(() =>
    assert.ok(!view.getByRole<HTMLButtonElement>("button", { name: "Next" }).disabled),
  );
  next();
  const teams = view.getByRole<HTMLInputElement>("spinbutton", { name: "Teams" });
  change(teams, { target: { value: "20" } });
  click(view.getByRole("button", { name: "Teams −" }));
  assert.equal(teams.value, "19");
  next();
  assert.match(view.container.textContent!, /Matches when full: 18/);
  click(view.getByRole("radio", { name: "Golden goal" }));
  click(view.getByRole("button", { name: "Minutes per extra-time half −" }));
  click(view.getByRole("button", { name: "Substitution limit per team (optional) +" }));
  submit(view.container.querySelector("form")!);
  await rtl.waitFor(() => assert.equal(bodies.length, 1));
  const { timezone, ...sent } = bodies[0]!;
  assert.equal(typeof timezone, "string");
  assert.deepEqual(sent, {
    name: "Houma Cup",
    format: "FIVE_V_FIVE",
    competition: "KNOCKOUT",
    extraTime: { mode: "GOLDEN_GOAL", halfDurationMinutes: 14, substitutionLimit: 5 },
    maxTeams: 19,
  });
  click(view.getByRole("radio", { name: "League" }));
  assert.equal(teams.value, "16");
  assert.match(view.container.textContent!, /Matches when full: 120/);
  assert.equal(view.queryByText("Extra time"), null);
  rtl.cleanup();
});

test("the tournament venue is read from whichever kind was chosen", async () => {
  await openFlowDom(() => []);
  const { readTournamentVenue } =
    await import("../packages/frontend/src/tournaments/CreateTournamentFlow.js");
  const read = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return readTournamentVenue(data);
  };
  assert.deepEqual(read({ placeId: "p" }), { kind: "PITCH", placeId: "p" });
  assert.deepEqual(read({ communityId: "c" }), { kind: "COMMUNITY", communityId: "c" });
  assert.deepEqual(read({ address: "19 Rue du Stade", venueName: "Stade A" }), {
    kind: "ADDRESS",
    address: "19 Rue du Stade",
    name: "Stade A",
  });
  assert.deepEqual(read({ address: "", venueName: "Stade A" }), {
    kind: "ADDRESS",
    address: "Stade A",
  });
  assert.equal(read({ address: "  ", communityId: "" }), null);
});
