import assert from "node:assert/strict";
import test from "node:test";
import { openArena } from "./helpers/arena-page.js";

const nothing = () => ({ items: [], nextCursor: null });
const gate = { name: "Confirm your age" };

test("Arena asks the age once, and remembers 16 or older", async () => {
  const first = await openArena(null, "/arena", nothing, undefined, undefined, null);
  await first.view.findByRole("dialog", gate);
  first.rtl.fireEvent.click(first.view.getByRole("button", { name: "I’m 16 or older" }));
  assert.ok(first.view.queryByRole("dialog", gate) === null);
  assert.equal(window.localStorage.getItem("hooma.arena.age"), "16+");
  first.rtl.cleanup();

  const again = await openArena(null, "/arena", nothing, undefined, undefined, "16+");
  await again.view.findByRole("heading", { name: "HOOMA Arena" });
  assert.ok(again.view.queryByRole("dialog", gate) === null);
  again.rtl.cleanup();
});

test("someone under 16 looks around but cannot tick the 16+ box", async () => {
  const { view, rtl } = await openArena(null, "/arena", nothing, undefined, undefined, null);
  rtl.fireEvent.click(await view.findByRole("button", { name: "I’m under 16" }));
  assert.ok(view.queryByRole("dialog", gate) === null);
  assert.equal(window.localStorage.getItem("hooma.arena.age"), "under");

  const React = await import("react");
  const { Over16Check } = await import("../packages/frontend/src/arena/Over16Check.js");
  const box = rtl.render(React.createElement(Over16Check));
  const input = box.getByLabelText<HTMLInputElement>("HOOMA Arena is for athletes 16 and over.");
  rtl.fireEvent.click(input);
  assert.equal(input.checked, false);
  rtl.cleanup();
});
