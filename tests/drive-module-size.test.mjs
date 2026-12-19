// Stage 0 size guard for the Drive (Ride) module. RED by design until the frontend engine extraction
// and backend split land; the budgets are the target, not the current state.
// Enforced only with DRIVE_SIZE_GUARD=enforce so the red baseline does not break unrelated CI; the
// enforcement flag is switched on in CI once the split lands.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const BUDGETS = [
  ["packages/frontend/src/rides/RideRequestCreatePage.tsx", 300],
  ["packages/frontend/src/rides/RideOfferCreatePage.tsx", 300],
  ["packages/frontend/src/rides/RideMinePage.tsx", 400],
  ["packages/frontend/src/rides/use-ride-request-draft.ts", 400],
  ["packages/frontend/src/rides/use-ride-offer-draft.ts", 400],
  ["packages/frontend/src/rides/RideRequestPickupSections.tsx", 400],
  ["packages/frontend/src/rides/RideRequestPanels.tsx", 400],
  ["packages/frontend/src/rides/RideOfferPanels.tsx", 400],
  ["apps/api/src/modules/rides/application/ride.service.ts", 450],
  ["apps/api/src/modules/rides/infrastructure/prisma-ride.repository.ts", 700],
];

for (const [file, max] of BUDGETS) {
  test(
    `${file} stays within ${max} lines`,
    { skip: process.env.DRIVE_SIZE_GUARD !== "enforce" },
    async () => {
      const lines = (await readFile(file, "utf8")).split("\n").length;
      assert.ok(lines <= max, `${file} has ${lines} lines; budget ${max}`);
    },
  );
}
