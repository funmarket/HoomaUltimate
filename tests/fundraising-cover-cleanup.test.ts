import assert from "node:assert/strict";
import test from "node:test";
import { FUNDRAISER_COVER_RECONCILE_TOPIC } from "@hooma/contracts/fundraising";
import { buildMediaObjectKey } from "@hooma/media-processing";
import { createFundraiserCoverCleanupHandler } from "../apps/worker/src/fundraising/fundraiser-cover-cleanup.js";

const scope = "staging" as const;
const fundraiserId = "fundraiser-1";
const mediaId = "cover-1";
const objectKey = buildMediaObjectKey({
  scope,
  namespace: "FUNDRAISER_COVER",
  ownerId: fundraiserId,
  mediaId,
  variant: "master",
});

function event(key: string) {
  return {
    id: mediaId,
    topic: FUNDRAISER_COVER_RECONCILE_TOPIC,
    aggregateType: "FundraiserMedia",
    aggregateId: fundraiserId,
    payload: { fundraiserId, mediaId, objectKey: key },
    attempts: 0,
  };
}

test("Fundraising cover cleanup removes only unreferenced owner-scoped objects", async () => {
  const removed: string[] = [];
  const handler = createFundraiserCoverCleanupHandler(
    {
      fundraiserMedia: { findFirst: async () => null },
    } as never,
    { remove: async (key: string) => void removed.push(key) } as never,
    scope,
  );
  await handler(event(objectKey));
  assert.deepEqual(removed, [objectKey]);
});

test("Fundraising cover cleanup rejects keys outside the Fundraising namespace", async () => {
  const handler = createFundraiserCoverCleanupHandler(
    {
      fundraiserMedia: { findFirst: async () => null },
    } as never,
    { remove: async () => assert.fail("invalid keys must not be removed") } as never,
    scope,
  );
  await assert.rejects(
    handler(event("staging/media/v1/request-photo/fundraiser-1/cover-1/master.webp")),
  );
});
