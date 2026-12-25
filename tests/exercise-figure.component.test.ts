import assert from "node:assert/strict";
import { existsSync, readdirSync, statSync } from "node:fs";
import test, { mock } from "node:test";
import { EXERCISES, type BuiltInExercise } from "../packages/frontend/src/training/exercises";
import { isStanding, posesOf } from "../packages/frontend/src/training/figure/poses";
import { openFlowDom } from "./helpers/flow-dom";

const folder = new URL("../apps/web/public", import.meta.url).pathname;
const names = Object.keys(EXERCISES) as BuiltInExercise[];

test("every picture named exists, is small, and none lies unused", () => {
  const used = new Set(
    (["WOMAN", "MAN"] as const).flatMap((person) => names.flatMap((name) => posesOf(name, person))),
  );
  for (const file of used) {
    assert.ok(existsSync(folder + file), file);
    assert.ok(statSync(folder + file).size < 40_000, file);
  }
  assert.deepEqual(
    readdirSync(`${folder}/training`).sort(),
    [...used].map((file) => file.slice("/training/".length)).sort(),
  );
  assert.equal(posesOf("EIGHT_COUNT", "MAN").length, 8);
  for (const person of ["WOMAN", "MAN"] as const)
    assert.deepEqual(
      names.filter((name) => posesOf(name, person).length === 0).sort(),
      ["JUMP_ROPE", "PULL_UPS", "RUN", "SPRINT", "STRETCH"],
      "everything else is shown",
    );
  assert.equal(isStanding(posesOf("SQUATS", "MAN")), true);
  assert.equal(isStanding(posesOf("PLANK", "WOMAN")), false);
});

test("a figure moves, stands still when asked, and steps aside when a picture is missing", async () => {
  const { React, rtl } = await openFlowDom(() => ({}));
  const { ExerciseFigure } =
    await import("../packages/frontend/src/training/figure/ExerciseFigure.js");
  const show = (exercise: BuiltInExercise, moving: boolean) =>
    React.createElement(ExerciseFigure, { exercise, person: "WOMAN" as const, moving });
  Object.defineProperty(document, "hidden", { value: false, configurable: true });
  mock.timers.enable({ apis: ["setInterval"] });
  const view = rtl.render(show("SQUATS", true));
  const shown = () => view.container.querySelector('img[data-shown="true"]')?.getAttribute("src");
  assert.equal(shown(), "/training/woman-stand.webp");
  rtl.act(() => mock.timers.tick(1_100));
  assert.equal(shown(), "/training/woman-squat-down.webp");
  view.rerender(show("SQUATS", false));
  assert.equal(view.container.querySelectorAll("img").length, 1, "a still one loads one picture");
  assert.equal(shown(), "/training/woman-squat-down.webp");
  rtl.fireEvent.error(view.container.querySelector("img")!);
  assert.equal(view.container.innerHTML, "");
  view.rerender(show("PLANK", true));
  assert.equal(shown(), "/training/woman-plank-elbows.webp", "the next exercise has its own");
  view.unmount();

  Object.defineProperty(globalThis, "matchMedia", {
    value: () => ({ matches: true }),
    configurable: true,
  });
  const calm = rtl.render(show("SQUATS", true));
  assert.equal(calm.container.querySelectorAll('img[data-shown="true"]').length, 2);
  calm.unmount();
  mock.timers.reset();
});
