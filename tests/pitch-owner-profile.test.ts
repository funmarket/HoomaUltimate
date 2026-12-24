import assert from "node:assert/strict";
import test from "node:test";
import { profileVisibilityUpdateSchema } from "@hooma/contracts/profile";
import { PitchOwnerProfileService } from "../apps/api/src/modules/pitch/application/pitch-owner-profile.service.js";

test("Pitch public profile does not query ownership when disclosure is disabled", async () => {
  let queries = 0;
  const service = new PitchOwnerProfileService(
    {
      listApprovedPitches: async () => {
        queries++;
        return { places: [], nextCursor: null };
      },
    },
    { forUsername: async () => ({ userId: "owner", showOwnership: false }) },
  );
  assert.deepEqual(await service.publicProfile("owner"), { places: [], nextCursor: null });
  assert.equal(queries, 0);
});

test("Profile visibility patches preserve unrelated preferences and reject empty or invented permissions", () => {
  assert.deepEqual(
    profileVisibilityUpdateSchema.parse({ showPitchOwnershipOnPublicProfile: true }),
    { showPitchOwnershipOnPublicProfile: true },
  );
  assert.equal(profileVisibilityUpdateSchema.safeParse({}).success, false);
  assert.equal(profileVisibilityUpdateSchema.safeParse({ partner: true }).success, false);
});
