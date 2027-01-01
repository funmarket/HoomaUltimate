import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFileSync(resolve(root, path), "utf8");
const readme = read("README.md");
const agents = read("AGENTS.md");

function section(markdown, heading) {
  const lines = markdown.split(/\r?\n/);
  const start = lines.indexOf("## " + heading);
  assert.notEqual(start, -1, "Missing README section: " + heading);
  const end = lines.findIndex((line, index) => index > start && line.startsWith("## "));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n");
}

function links(markdown) {
  return [...markdown.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1]);
}

function headingAnchors(markdown) {
  return new Set(
    [...markdown.matchAll(/^#{1,6}\s+(.+)$/gm)].map(([, title]) =>
      title
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, "")
        .replace(/\s/g, "-"),
    ),
  );
}

const domain = section(readme, "Domain navigation");
const shared = section(readme, "Shared cross-domain navigation");
const targets = links(domain + "\n" + shared).filter((link) => !/^[a-z]+:\/\//i.test(link));

test("Markdown heading anchors preserve adjacent spaces around removed punctuation", () => {
  assert.ok(
    headingAnchors("## 3.0 Global UX Remodeling — governing design standard (Rev47)").has(
      "30-global-ux-remodeling--governing-design-standard-rev47",
    ),
  );
});

test("README domain navigation maps every installed API module", () => {
  const modulesPath = "apps/api/src/modules";
  const modules = readdirSync(resolve(root, modulesPath), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => modulesPath + "/" + entry.name);
  const mapped = new Set(targets.map((link) => link.split("#")[0]));
  assert.deepEqual(
    modules.filter((module) => !mapped.has(module)),
    [],
    "Map newly added domain modules to their owning source, contracts and focused checks",
  );
});

test("README navigation points to existing source, contracts, tests and headings", () => {
  assert.ok(targets.length > 0, "The navigation tables must contain actual links");
  const missing = targets.filter((link) => {
    const [path, anchor] = link.split("#");
    if (!existsSync(resolve(root, path))) return true;
    return anchor ? !headingAnchors(read(path)).has(anchor) : false;
  });
  assert.deepEqual(missing, [], "Update stale navigation links when source changes");
});

test("AGENTS routes agents to both canonical README navigation sections", () => {
  const anchors = headingAnchors(readme);
  const agentLinks = new Set(links(agents));
  for (const anchor of ["domain-navigation", "shared-cross-domain-navigation"]) {
    assert.ok(agentLinks.has("README.md#" + anchor), "Missing AGENTS navigation link: " + anchor);
    assert.ok(anchors.has(anchor), "Missing README heading: " + anchor);
  }
});
