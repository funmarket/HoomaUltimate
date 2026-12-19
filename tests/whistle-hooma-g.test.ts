import assert from "node:assert/strict";
import test from "node:test";
import { whistleSendSchema } from "@hooma/contracts/whistle";
import {
  ordinaryWhistleScope,
  scopedWhistleUsage,
} from "../apps/api/src/modules/whistle/domain/ordinary-whistle-quota.js";

test("HOOMA-G accepts only original presets and cannot accidentally send a draft", () => {
  assert.deepEqual(whistleSendSchema.parse({ hoomaG: "save" }), { hoomaG: "save" });
  assert.equal(whistleSendSchema.safeParse({ hoomaG: "invented" }).success, false);
  assert.equal(whistleSendSchema.safeParse({ hoomaG: "save", body: "don't send" }).success, false);
  assert.deepEqual(whistleSendSchema.parse({ body: "⚽ What a save!" }), {
    body: "⚽ What a save!",
  });
});

test("group and private quota usage are separate and legacy usage is not erased early", () => {
  assert.equal(ordinaryWhistleScope("TEAM"), "GROUP");
  assert.equal(ordinaryWhistleScope("EVENT"), "GROUP");
  assert.equal(ordinaryWhistleScope("RIDE_REQUEST_RESPONSE"), "PRIVATE");
  const resetsAt = new Date("2030-01-01T00:00:00Z");
  const quota = { used: 14, groupUsed: 8, privateUsed: 3, scopeResetsAt: resetsAt, resetsAt };
  assert.equal(scopedWhistleUsage(quota, "GROUP"), 11);
  assert.equal(scopedWhistleUsage(quota, "PRIVATE"), 6);
  assert.equal(scopedWhistleUsage({ ...quota, scopeResetsAt: null }, "PRIVATE"), 14);
});
