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
  const figure = () => view.container.ownerDocument.querySelector(".training-run__figure img");
  await tap(/^At home/);
  await view.findByRole("heading", { name: "Train at home" });
  fireEvent.click(view.getByRole("radio", { name: "Men" }));
  fireEvent.click(view.getByRole("radio", { name: "Tone up" }));
  fireEvent.click(view.getByRole("radio", { name: "5 min" }));
  await tap("Start Quiet floor");
  assert.match(figure()!.getAttribute("src")!, /\/man-bridge-down/, "the chosen figure shows it");
  await tap("Swap for Donkey kicks");
  await tap("Donkey kicks. Tap anywhere to count");
  await tap("Donkey kicks. Tap anywhere to count");
  assert.equal(view.queryByRole("button", { name: /^Swap/ }), null, "nothing done is lost");
  await tap("Take one off");
  back();

  await tap(/^At home/);
  await view.findByText("You have a training open");
  await tap("Carry on");
  assert.equal(
    (await view.findByRole("button", { name: /Tap anywhere/ })).textContent?.includes("1of 20"),
    true,
  );
  await tap("End");
  await view.findByText("Well done");
  back();
  await tap(/^At home/);
  await tap("Save training");
  await view.findByText("Saved. Only you can see it.");
  const [session] = saved("/sessions");
  assert.equal(saved("/sessions").length, 1);
  assert.deepEqual(session?.body.results, [{ itemIndex: 0, round: 0, value: 1 }]);
  assert.equal((session?.body.items as { exercise: string }[])[0]?.exercise, "DONKEY_KICKS");
  await tap("Close");
  const kept = () => Object.keys(window.localStorage);
  assert.deepEqual(kept(), ["hooma-training-choices"]);

  // The name opens the same training to change it; Back returns to the choices.
  await tap(/^At home/);
  await tap(/^Quiet floor.*Change it/);
  const order = () =>
    [...document.querySelectorAll(".training-amounts strong")].map((name) => name.textContent);
  assert.deepEqual(order(), ["Glute bridge", "Superman", "Leg raises", "Knee push-ups"]);
  await tap("Move Glute bridge down");
  await tap("Remove Leg raises");
  await tap("Swap Superman for Pull-ups");
  assert.deepEqual(order(), ["Pull-ups", "Glute bridge", "Knee push-ups"]);
  back();
  back();
  await view.findByRole("heading", { name: "Train at home" });
  back();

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
  assert.deepEqual(kept(), ["hooma-training-choices"]);
  view.unmount();

  const guest = rtl.render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "" } },
      React.createElement(ReadyTrainings, { userId: null, signInHref: "/sign-in" }),
    ),
  );
  fireEvent.click(guest.getByRole("button", { name: /^At home/ }));
  await guest.findByRole("heading", { name: "Train at home" });
  // "New this week" rotates and can name the same training, so look in the trainings list only.
  const trainings = rtl.within(guest.getByRole("list", { name: "Trainings" }));
  assert.ok(trainings.getByText("Quiet floor"), "a guest sees the trainings");
  assert.equal(guest.queryByRole("button", { name: /^Start/ }), null);
  guest.unmount();
});
