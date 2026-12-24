import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom";

type Body = { name: string; results: Record<string, unknown>[] };
type Position = { coords: Record<string, number>; timestamp: number };

test("a run is measured, kept through a closed app and saved without its route", async (t) => {
  const saves: { url: string; body: Body }[] = [];
  const { React, rtl } = await openFlowDom((url, init) => {
    if (init?.body) saves.push({ url, body: JSON.parse(String(init.body)) as Body });
    return {};
  });
  const storage = window.localStorage;
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  const watching = new Map<number, [(p: Position) => void, (e: { code: number }) => void]>();
  Object.defineProperty(window.navigator, "geolocation", {
    configurable: true,
    value: {
      watchPosition: (found: (p: Position) => void, failed: (e: { code: number }) => void) => {
        watching.set(watching.size + 1, [found, failed]);
        return watching.size;
      },
      clearWatch: (id: number) => watching.delete(id),
    },
  });
  t.mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"], now: 1_800_000_000_000 });
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { RunFlow } = await import("../packages/frontend/src/training/RunFlow.js");
  const { readRoutes } = await import("../packages/frontend/src/training/run-store.js");
  const { dismissTopDismissibleLayer } =
    await import("../packages/frontend/src/navigation/dismissible-layers.js");
  const { act, fireEvent } = rtl;

  let closed = 0;
  const open = () =>
    rtl.render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "" } },
        React.createElement(RunFlow, {
          userId: "ana",
          opening: 1,
          open: true,
          onClose: () => void (closed += 1),
        }),
      ),
    );
  let view = open();
  const button = (name: string | RegExp) => view.getByRole("button", { name });
  const tap = (name: string | RegExp) => act(() => void fireEvent.click(button(name)));
  const wait = (ms: number) => act(() => t.mock.timers.tick(ms));
  const distance = (expected: number) => {
    const shown = Number(/([\d.]+) km/.exec(view.container.textContent!)![1]);
    assert.ok(Math.abs(shown - expected) <= 0.02, `${shown} km, not about ${expected}`);
  };
  let metres = 0;
  const run = async (seconds: number, speed: number) => {
    for (let i = 0; i < seconds; i += 1) {
      wait(1_000);
      metres += speed;
      const position = {
        coords: { latitude: 36.8 + metres / 111_195, longitude: 10.18, accuracy: 5 },
        timestamp: Date.now(),
      };
      act(() => watching.forEach(([found]) => found(position)));
    }
  };

  await t.test("a free run counts distance, and a pause does not", async () => {
    tap("Start run");
    view.getByText("Looking for GPS");
    await run(301, 4);
    view.getByText("GPS on");
    distance(1.2);
    view.getByText("4:10 /km");
    tap("Pause");
    assert.equal(watching.size, 0, "the phone stops looking for a position");
    wait(60_000);
    view.getByText("5:01");
    metres += 500;
    tap("Carry on");
    await run(50, 4);
    view.getByText("5:51");
    distance(1.4);
  });

  await t.test("a locked screen takes no touch and no Back until it is held", () => {
    tap("Lock");
    assert.equal(view.queryByRole("button", { name: "Pause" }), null);
    act(() => void dismissTopDismissibleLayer());
    assert.equal(closed, 0);
    const hold = button("Hold to unlock");
    act(() => void fireEvent.pointerDown(hold));
    wait(400);
    act(() => void fireEvent.pointerUp(hold));
    wait(1_000);
    assert.equal(view.queryByRole("button", { name: "Pause" }), null);
    act(() => void fireEvent.pointerDown(hold));
    wait(1_000);
    button("Pause");
  });

  await t.test("a run cut off by the phone is offered again, without the time away", () => {
    view.unmount();
    assert.equal(watching.size, 0);
    wait(3_600_000);
    view = open();
    view.getByText("You have a training open");
    tap("Carry on");
    button("Pause");
    view.getByText(/^5:[45]\d$/);
  });

  await t.test("saving sends totals only and keeps the route on this phone", async () => {
    await run(20, 4);
    tap("Pause");
    tap("Finish");
    view.getByText("Well done");
    view.getByText(/Part of this run was not measured/);
    t.mock.timers.reset();
    // No street map in this test, so the route is drawn alone.
    await view.findByRole("img", { name: "Your route" });
    tap("Save training");
    await view.findByText("Saved. Only you can see it.");
    assert.equal(saves.length, 1);
    const [result] = saves[0]!.body.results;
    assert.deepEqual(Object.keys(result!).sort(), [
      "distanceMeters",
      "itemIndex",
      "round",
      "splitSeconds",
      "value",
    ]);
    assert.ok(
      Math.abs(Number(result!.distanceMeters) - 1_470) < 30,
      String(result!.distanceMeters),
    );
    assert.deepEqual(result!.splitSeconds, [250]);
    assert.doesNotMatch(JSON.stringify(saves), /36\.8|latitude|segments/);
    assert.equal(readRoutes("ana").length, 1);
    assert.equal(readRoutes("ben").length, 0);
    tap("Close");
    assert.equal(closed, 1);
    view.unmount();
  });
});

test("without a location the run is still a timer, and the plan moves on", async (t) => {
  const { React, rtl } = await openFlowDom(() => ({}));
  const storage = window.localStorage;
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  Object.defineProperty(window.navigator, "geolocation", {
    configurable: true,
    value: {
      watchPosition: (_found: unknown, failed: (e: { code: number }) => void) => {
        queueMicrotask(() => failed({ code: 1 }));
        return 1;
      },
      clearWatch: () => undefined,
    },
  });
  t.mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"], now: 1_800_000_000_000 });
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { RunFlow } = await import("../packages/frontend/src/training/RunFlow.js");
  const { nextPlanned } = await import("../packages/frontend/src/training/run-store.js");
  const { act, fireEvent } = rtl;
  const view = rtl.render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "" } },
      React.createElement(RunFlow, {
        userId: "ana",
        opening: 1,
        open: true,
        onClose: () => undefined,
      }),
    ),
  );
  const tap = (name: string) => act(() => void fireEvent.click(view.getByRole("button", { name })));
  act(() => void fireEvent.click(view.getByRole("radio", { name: "First 5 km" })));
  view.getByText(/8 times: run 1 min, walk 1 min 30 s/);
  tap("Start run");
  await act(async () => undefined);
  view.getByText("Location is off. The time still counts, the distance does not.");
  view.getByText("Next: Run 1 min");
  act(() => t.mock.timers.tick(301_000));
  view.getByText("0:59");
  act(() => t.mock.timers.tick(1_600_000));
  view.getByText("Plan done");
  tap("Pause");
  tap("Finish");
  view.getByText("The distance was not measured.");
  t.mock.timers.reset();
  tap("Save training");
  await view.findByText("Saved. Only you can see it.");
  assert.deepEqual(nextPlanned("ana"), { week: 1, run: 2 });
  assert.equal(nextPlanned("ben"), null);
  view.unmount();
});
