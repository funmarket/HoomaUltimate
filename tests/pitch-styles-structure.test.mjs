import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import postcss from "postcss";
import test from "node:test";
import { readPitchCss } from "./helpers/read-pitch-css.ts";

function normalize(node) {
  if (node.type === "rule")
    return { type: node.type, selector: node.selector, nodes: node.nodes.map(normalize) };
  if (node.type === "atrule")
    return {
      type: node.type,
      name: node.name,
      params: node.params,
      nodes: node.nodes?.map(normalize) ?? null,
    };
  if (node.type === "decl")
    return { type: node.type, prop: node.prop, value: node.value, important: node.important };
  if (node.type === "comment") return { type: node.type, text: node.text };
  throw new Error(`Unexpected CSS node ${node.type}`);
}

test("Pitch style segments preserve their governed imports and reviewed cascade", async () => {
  const pitchEntry = new URL("../packages/frontend/src/pitch/pitch.css", import.meta.url);
  const detailEntry = new URL("../packages/frontend/src/pitch/pitch-detail.css", import.meta.url);
  const [pitchIndex, detailIndex, frontendIndex] = await Promise.all([
    readFile(pitchEntry, "utf8"),
    readFile(detailEntry, "utf8"),
    readFile(new URL("../packages/frontend/src/index.ts", import.meta.url), "utf8"),
  ]);
  const pitchImports = [...pitchIndex.matchAll(/^@import\s+["']([^"']+)["'];$/gm)].map(
    (match) => match[1],
  );
  const detailImports = [...detailIndex.matchAll(/^@import\s+["']([^"']+)["'];$/gm)].map(
    (match) => match[1],
  );

  assert.equal(pitchImports.length, 10);
  assert.equal(detailImports.length, 1);
  assert.deepEqual(pitchImports.slice(0, 6), [
    "./pitch-layout.css",
    "./pitch-search-discovery.css",
    "./pitch-detail-cards.css",
    "./pitch-resource-management.css",
    "./pitch-claims-and-place-details.css",
    "./pitch-directory-submission.css",
  ]);
  assert.deepEqual(pitchImports.slice(6), [
    "./pitch-calendar.css",
    "./pitch-booking-operations.css",
    "./pitch-correction-ui.css",
    "./pitch-manage-dashboard.css",
  ]);
  assert.deepEqual(detailImports, ["./pitch-detail-bookings.css"]);
  assert.doesNotMatch(pitchIndex + detailIndex, /pitch-(?:detail-)?part-\d{2}-/);
  assert.ok(
    frontendIndex.indexOf('import "./pitch/pitch.css";') <
      frontendIndex.indexOf('import "./pitch/pitch-detail.css";'),
  );
  assert.doesNotMatch(frontendIndex, /pitch-bookings\.css/);

  const roots = [
    postcss.parse(
      await readPitchCss(pitchEntry, ["./pitch-correction-ui.css", "./pitch-manage-dashboard.css"]),
    ),
    postcss.parse(await readPitchCss(detailEntry)),
  ];
  const factsSelectors = [
    ".pitch-detail-about__facts",
    ".pitch-detail-about__facts > div",
    ".pitch-detail-about__facts dt",
    ".pitch-detail-about__facts dd",
  ];
  const facts = roots.flatMap((root) =>
    root.nodes.filter((node) => node.type === "rule" && factsSelectors.includes(node.selector)),
  );
  assert.deepEqual(
    facts.map((node) => node.selector),
    factsSelectors,
  );
  assert.ok(facts.every((node) => node.nodes.length > 0));
  // The new Pitch About facts are additive. Retain the exact reviewed cascade for all existing rules.
  const cascade = roots.flatMap((root) =>
    root.nodes.filter((node) => !facts.includes(node)).map(normalize),
  );
  assert.equal(cascade.length, 391);
  assert.equal(
    createHash("sha256").update(JSON.stringify(cascade)).digest("hex"),
    "fab6760f0315886726341f20585cd10c9b1dfae1c6b23066a91bad02042dee6f",
    "ordered selectors, declarations, media blocks and cascade retain the reviewed Pitch presentation",
  );
});
