import assert from "node:assert/strict";
import test from "node:test";
import { openPlayFilterSchema } from "../packages/contracts/src/play.ts";
import {
  openPlayFilterSql,
  openPlayFilterWhere,
} from "../apps/api/src/modules/events/infrastructure/prisma-open-play.reader.ts";

test("pitch game filter uses canonical place and excludes private communities in both readers", () => {
  const { placeId } = openPlayFilterSchema.parse({ placeId: "pitch-a" });
  const where = openPlayFilterWhere({ placeId });
  assert.deepEqual(where, {
    placeId: "pitch-a",
    OR: [{ communityId: null }, { community: { visibility: "PUBLIC" } }],
  });
  const sql = openPlayFilterSql({ placeId });
  assert.deepEqual(sql.values, ["pitch-a"]);
  assert.match(sql.sql, /e\."placeId" = \?/);
  assert.match(sql.sql, /c\.visibility = 'PUBLIC'/);
  assert.deepEqual(openPlayFilterWhere({}), {});
});
