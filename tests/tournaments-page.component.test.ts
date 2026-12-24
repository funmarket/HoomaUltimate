import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom.js";

test("Tournaments opens on In progress, and each tab reads its own status", async () => {
  const reads: (string | null)[] = [];
  const { React, rtl } = await openFlowDom((url) => {
    reads.push(new URL(url).searchParams.get("status"));
    return { items: [], nextCursor: null };
  });
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { TournamentsPage } =
    await import("../packages/frontend/src/tournaments/TournamentsPage.js");
  const view = rtl.render(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(TournamentsPage),
      ),
    ),
  );
  const pressed = () => view.getByRole("button", { pressed: true }).textContent;
  await view.findByText("No tournaments here yet.");
  assert.equal(pressed(), "In progress");
  assert.deepEqual(reads, ["IN_PROGRESS"]);
  for (const [name, status] of [
    ["Open", "REGISTRATION_OPEN"],
    ["Finished", "COMPLETED"],
  ] as const) {
    rtl.fireEvent.click(view.getByRole("button", { name }));
    await rtl.waitFor(() => assert.equal(reads.at(-1), status));
    assert.equal(pressed(), name);
  }
  rtl.cleanup();
});
