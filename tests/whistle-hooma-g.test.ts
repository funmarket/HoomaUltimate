import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import sharp from "sharp";
import { HOOMA_G_ENGLISH, HOOMA_G_PRESETS, whistleSendSchema } from "@hooma/contracts/whistle";

const originalPresets = [
  "goal",
  "miss",
  "easy",
  "pass",
  "respect",
  "how",
  "go",
  "no",
  "calm",
  "sorry",
  "save",
] as const;

test("HOOMA-G accepts all 33 registered presets and cannot accidentally send a draft", () => {
  assert.equal(HOOMA_G_PRESETS.length, 33);
  assert.equal(new Set(HOOMA_G_PRESETS).size, 33);
  assert.deepEqual(HOOMA_G_PRESETS.slice(0, 11), originalPresets);
  for (const preset of HOOMA_G_PRESETS) {
    assert.deepEqual(whistleSendSchema.parse({ hoomaG: preset }), { hoomaG: preset });
    assert.ok(
      [...new Intl.Segmenter().segment(`⚽ ${HOOMA_G_ENGLISH[preset]}`)].length <= 33,
      preset,
    );
  }
  assert.deepEqual(whistleSendSchema.parse({ hoomaG: "save" }), { hoomaG: "save" });
  assert.equal(whistleSendSchema.safeParse({ hoomaG: "invented" }).success, false);
  assert.equal(whistleSendSchema.safeParse({ hoomaG: "save", body: "don't send" }).success, false);
  assert.deepEqual(whistleSendSchema.parse({ body: "⚽ What a save!" }), {
    body: "⚽ What a save!",
  });
});

test("all original HOOMA-G ball silhouettes normalize to the same height, including the keeper", async () => {
  const { hoomaGImage, hoomaGBallSizing } =
    await import("../packages/frontend/dist/whistle/hooma-g.js");
  for (const preset of originalPresets) {
    const svg = readFileSync(`apps/web/artwork/hooma-g/hooma-g-${preset}.svg`, "utf8");
    const canvas = Number(svg.match(/viewBox="0 0 \d+ (\d+)"/)?.[1]);
    const clip = svg.match(/<clipPath[^>]*>[\s\S]*?<path[^>]*\sd="([^"]+)"/)?.[1] ?? "";
    const main = clip.split("M").sort((a, b) => b.length - a.length)[0] ?? "";
    const coords = (main.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    const ys = coords.filter((_, index) => index % 2 === 1);
    const ball = Math.max(...ys) - Math.min(...ys);
    assert.ok(ball > 100 && ball < 102, preset);
    const sizing = hoomaGBallSizing(preset) as Record<string, number>;
    const meta = await sharp(readFileSync(`apps/web/public${hoomaGImage(preset)}`)).metadata();
    // Rasterization rounds dimensions to whole pixels while preserving source silhouette scale.
    assert.ok(Math.abs(meta.height! - (canvas * 256) / ball) <= 1, preset);
    assert.equal(Math.round(meta.height! / sizing["--hooma-g-art-scale"]!), 256, preset);
  }
});

test("all 33 HOOMA-G assets are transparent WebPs, lightweight and localized in all seven languages", async () => {
  const { hoomaGCaption, hoomaGImage, hoomaGBallSizing } =
    await import("../packages/frontend/dist/whistle/hooma-g.js");
  const expected = HOOMA_G_PRESETS.map((preset) => `hooma-g-${preset}.webp`).sort();
  assert.deepEqual(readdirSync("apps/web/public/hooma-g").sort(), expected);
  let bytes = 0;
  for (const preset of HOOMA_G_PRESETS) {
    assert.equal(hoomaGImage(preset), `/hooma-g/hooma-g-${preset}.webp`);
    const file = readFileSync(`apps/web/public${hoomaGImage(preset)}`);
    bytes += file.length;
    const meta = await sharp(file).metadata();
    assert.equal(meta.format, "webp", preset);
    assert.equal(meta.hasAlpha, true, preset);
    const scale = (hoomaGBallSizing(preset) as Record<string, number>)["--hooma-g-art-scale"]!;
    assert.equal(Math.round(meta.height! / scale), 256, preset);
    for (const locale of ["en", "ar", "fr", "it", "es", "pt-BR", "de"]) {
      assert.ok(hoomaGCaption(preset, locale)?.trim(), `${preset}: ${locale}`);
    }
  }
  assert.ok(bytes < 1_000_000, `complete pack is ${bytes} bytes`);
  assert.equal(hoomaGCaption("queen", "ar"), "ملكة التيران!");
  assert.equal(hoomaGCaption("thumbs", "ar"), "مريڨل !");
  assert.equal(hoomaGCaption("thinking", "ar"), "خلّيني نفكر!");
  assert.equal(hoomaGCaption("cooked", "ar"), "أنا جبت آخري!");
});
