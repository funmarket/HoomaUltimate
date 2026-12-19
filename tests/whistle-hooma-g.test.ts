import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { HOOMA_G_PRESETS, whistleSendSchema } from "@hooma/contracts/whistle";

test("HOOMA-G accepts only original presets and cannot accidentally send a draft", () => {
  assert.deepEqual(whistleSendSchema.parse({ hoomaG: "save" }), { hoomaG: "save" });
  assert.equal(whistleSendSchema.safeParse({ hoomaG: "invented" }).success, false);
  assert.equal(whistleSendSchema.safeParse({ hoomaG: "save", body: "don't send" }).success, false);
  assert.deepEqual(whistleSendSchema.parse({ body: "⚽ What a save!" }), {
    body: "⚽ What a save!",
  });
});

test("all original HOOMA-G ball silhouettes normalize to the same height, including the keeper", async () => {
  const { hoomaGBallSizing } = await import("../packages/frontend/dist/whistle/hooma-g.js");
  for (const preset of HOOMA_G_PRESETS) {
    const svg = readFileSync(`apps/web/public/hooma-g/hooma-g-${preset}.svg`, "utf8");
    const canvas = Number(svg.match(/viewBox="0 0 \d+ (\d+)"/)?.[1]);
    const clip = svg.match(/<clipPath[^>]*>[\s\S]*?<path[^>]*\sd="([^"]+)"/)?.[1] ?? "";
    const main = clip.split("M").sort((a, b) => b.length - a.length)[0] ?? "";
    const coords = (main.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    const ys = coords.filter((_, index) => index % 2 === 1);
    const ball = Math.max(...ys) - Math.min(...ys);
    assert.ok(ball > 100 && ball < 102, preset);
    const sizing = hoomaGBallSizing(preset) as Record<string, number>;
    assert.ok(Math.abs((ball / canvas) * sizing["--hooma-g-art-scale"]! - 1) < 0.001, preset);
  }
});
