import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom";

type Call = { url: string; method: string; body: Record<string, unknown> };
const calls: Call[] = [];

test("a ready training starts with one tap, and Back never loses it", async () => {
  const { React, rtl } = await openFlowDom((url, init) => {
    calls.push({
      url,
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : {},
    });
    return {};
  });
  Object.defineProperty(globalThis, "localStorage", {
    value: window.localStorage,
    configurable: true,
  });
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { ReadyTrainings } = await import("../packages/frontend/src/training/ReadyTrainings.js");
  const { dismissTopDismissibleLayer } =
    await import("../packages/frontend/src/navigation/dismissible-layers.js");
  const { fireEvent, act } = rtl;
  const view = rtl.render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "" } },
      React.createElement(ReadyTrainings, { userId: "ana", signInHref: null }),
    ),
  );
  const tap = async (name: string | RegExp) =>
    fireEvent.click(await view.findByRole("button", { name }));
  const saved = (path: string) => calls.filter(({ url }) => url.includes(path));
  const back = () => act(() => void dismissTopDismissibleLayer());

  assert.equal(calls.length, 0, "the Arena page asks for nothing by itself");
  await tap(/^Push-ups/);
  await tap("Push-ups. Tap anywhere to count");
  await tap("Push-ups. Tap anywhere to count");
  await tap("Take one off");
  back();

  await tap(/^Full body/);
  await view.findByText("You have a training open");
  await tap("Carry on");
  assert.equal(
    (await view.findByRole("button", { name: /Tap anywhere/ })).textContent?.includes("1of 15"),
    true,
  );
  await tap("End");
  await view.findByText("Well done");
  back();
  await tap(/^Push-ups/);
  await tap("Save training");
  await view.findByText("Saved. Only you can see it.");
  const [session] = saved("/sessions");
  assert.equal(saved("/sessions").length, 1);
  assert.deepEqual(session?.body.results, [{ itemIndex: 0, round: 0, value: 1 }]);
  await tap("Close");
  assert.equal(window.localStorage.length, 0);

  await tap("Build your own");
  const next = await view.findByRole("button", { name: "Next" });
  assert.equal((next as HTMLButtonElement).disabled, true);
  await tap(/^Squats/);
  await tap(/^Plank/);
  await view.findByText("2 exercises, 3 rounds, about 7 min");
  await tap("Next");
  await tap("Squats, times +");
  await tap("Start training");
  await view.findByRole("button", { name: "Squats. Tap anywhere to count" });
  await rtl.waitFor(() => assert.equal(saved("/sets/").length, 1));
  const set = saved("/sets/")[0]!;
  assert.equal(set.method, "PUT");
  assert.equal(set.body.name, "Squats, Plank");
  assert.deepEqual(
    (set.body.items as { target: number }[]).map(({ target }) => target),
    [21, 40],
  );
  await tap("All 21 done");
  await view.findByRole("button", { name: "Plank. Tap to pause" });
  await tap("End");
  await tap("Do not save");
  assert.equal(saved("/sessions").length, 1);
  assert.equal(window.localStorage.length, 0);
  view.unmount();
});
