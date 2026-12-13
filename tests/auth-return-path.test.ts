import assert from "node:assert/strict";
import test from "node:test";
import { safeInternalReturnPath } from "../packages/frontend/src/auth-return-path.ts";

test("safeInternalReturnPath keeps same-origin paths with their query and fragment", () => {
  assert.equal(safeInternalReturnPath("/teams"), "/teams");
  assert.equal(safeInternalReturnPath("/teams?x=1#a"), "/teams?x=1#a");
  assert.equal(safeInternalReturnPath("/"), "/");
  assert.equal(safeInternalReturnPath("/gamers/a%20b?q=%2F%2Fx"), "/gamers/a%20b?q=%2F%2Fx");
});

test("safeInternalReturnPath falls back for missing or empty input", () => {
  assert.equal(safeInternalReturnPath(null), "/");
  assert.equal(safeInternalReturnPath(undefined), "/");
  assert.equal(safeInternalReturnPath(""), "/");
  assert.equal(safeInternalReturnPath("", "/gamers"), "/gamers");
});

test("safeInternalReturnPath rejects protocol-relative and absolute destinations", () => {
  for (const value of [
    "//evil.example",
    "//evil.example/path",
    "https://evil.example",
    "http://evil.example/x",
    "javascript:alert(1)",
    "evil.example",
    "relative/path",
  ]) {
    assert.equal(safeInternalReturnPath(value), "/", value);
  }
});

test("safeInternalReturnPath rejects backslash forms that browsers treat as external", () => {
  for (const value of ["/\\evil.example", "/\\\\evil.example", "/\\/evil.example", "\\\\evil"]) {
    assert.equal(safeInternalReturnPath(value), "/", value);
  }
});

test("safeInternalReturnPath rejects control characters that URL parsing would strip", () => {
  for (const value of [
    "/\t/evil.example",
    "/\n/evil.example",
    "/\r/evil.example",
    "/\u0000x",
    "/teams\u007f",
    "/<TAB>/evil.example".replace("<TAB>", "\t"),
  ]) {
    assert.equal(safeInternalReturnPath(value), "/", JSON.stringify(value));
  }
});

test("safeInternalReturnPath rejects dot segments that normalise to a protocol-relative path", () => {
  assert.equal(safeInternalReturnPath("/..//evil.example"), "/");
  assert.equal(safeInternalReturnPath("/./..//evil.example"), "/");
});

test("safeInternalReturnPath rejects over-long values", () => {
  const long = `/${"a".repeat(2048)}`;
  assert.equal(safeInternalReturnPath(long), "/");
  assert.equal(safeInternalReturnPath(`/${"a".repeat(2000)}`).length, 2001);
});
