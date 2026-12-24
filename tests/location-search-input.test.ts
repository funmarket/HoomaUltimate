import assert from "node:assert/strict";
import test from "node:test";
import { locationSearchInputSchema } from "@hooma/contracts/geolocation";

test("the server accepts an address search only from three characters", () => {
  assert.equal(locationSearchInputSchema.safeParse({ query: "  Tu " }).success, false);
  assert.equal(locationSearchInputSchema.safeParse({ query: "Tun" }).success, true);
});
