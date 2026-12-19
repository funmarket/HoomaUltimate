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
  ["apps/api/src/modules/rides/application/ride-offer.service.ts", 450],
  ["apps/api/src/modules/rides/application/ride-request.service.ts", 450],
  ["apps/api/src/modules/rides/application/ride-participation.service.ts", 450],
  ["apps/api/src/modules/rides/application/ride-journey.validator.ts", 450],
  ["apps/api/src/modules/rides/application/ride-vehicle-photo.service.ts", 450],
  ["apps/api/src/modules/rides/application/ride-location.service.ts", 450],
  ["apps/api/src/modules/rides/application/ride-mine.service.ts", 450],
  ["apps/api/src/modules/rides/infrastructure/prisma-ride.repository.ts", 700],
  ["apps/api/src/modules/rides/infrastructure/prisma-ride-request.repository.ts", 700],
  ["apps/api/src/modules/rides/infrastructure/prisma-ride-participation.repository.ts", 700],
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
