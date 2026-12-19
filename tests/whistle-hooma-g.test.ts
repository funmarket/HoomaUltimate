import assert from "node:assert/strict";
import test from "node:test";
import { whistleSendSchema } from "@hooma/contracts/whistle";

test("HOOMA-G accepts only original presets and cannot accidentally send a draft", () => {
  assert.deepEqual(whistleSendSchema.parse({ hoomaG: "save" }), { hoomaG: "save" });
  assert.equal(whistleSendSchema.safeParse({ hoomaG: "invented" }).success, false);
  assert.equal(whistleSendSchema.safeParse({ hoomaG: "save", body: "don't send" }).success, false);
  assert.deepEqual(whistleSendSchema.parse({ body: "⚽ What a save!" }), {
    body: "⚽ What a save!",
  });
});
