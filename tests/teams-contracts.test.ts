import assert from "node:assert/strict";
import test from "node:test";
import { teamCreateSchema, teamUpdateSchema } from "@hooma/contracts";

const base = { name: "Independent FC" };

test("Team creation accepts an optional Community association without accepting blank ids", () => {
  assert.equal(teamCreateSchema.safeParse({ ...base, communityId: "community-1" }).success, true);
  assert.equal(teamCreateSchema.safeParse({ ...base, communityId: null }).success, true);
  assert.equal(teamCreateSchema.safeParse(base).success, true);
  assert.equal(teamCreateSchema.safeParse({ ...base, communityId: "" }).success, false);
  assert.equal(teamCreateSchema.safeParse({ ...base, communityId: 42 }).success, false);
});

test("Team updates cannot attach or detach a Community", () => {
  assert.equal(teamUpdateSchema.safeParse({ motto: "Community independent" }).success, true);
  const linked = teamUpdateSchema.safeParse({ communityId: "community-1" });
  const detached = teamUpdateSchema.safeParse({ communityId: null });
  assert.equal(linked.success, true);
  assert.equal(detached.success, true);
  if (linked.success) assert.equal("communityId" in linked.data, false);
  if (detached.success) assert.equal("communityId" in detached.data, false);
});
