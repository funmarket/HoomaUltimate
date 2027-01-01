import assert from "node:assert/strict";
import test from "node:test";
import {
  contactPhoneSchema,
  venueClassPack,
  venueCreditSummary,
  venueGymAccess,
} from "@hooma/contracts/venues";

test("prototype class packs apply only to compatible one-session products", () => {
  const listing = {
    kind: "CLASS",
    attributes: { "bundle-size": "10 hours", "bundle-discount": 20 },
  };
  assert.deepEqual(venueClassPack(listing, { unit: "SESSION", durationMinutes: 60 }), {
    count: 10,
    discount: 20,
  });
  assert.equal(venueClassPack(listing, { unit: "SESSION", durationMinutes: 90 }), null);
  assert.equal(
    venueClassPack({ ...listing, kind: "RENTAL" }, { unit: "SESSION", durationMinutes: 60 }),
    null,
  );
  assert.deepEqual(
    venueClassPack(
      { ...listing, attributes: { "bundle-size": "5 classes" } },
      { unit: "SESSION", durationMinutes: 45 },
    ),
    { count: 5, discount: 0 },
  );
});

test("credits derive from actual reservations and visits, never estimated or negative", () => {
  assert.deepEqual(venueCreditSummary({ kind: "CLASS_PACK", limit: 5 }, 1), {
    kind: "CLASS_PACK",
    limit: 5,
    used: 1,
    remaining: 4,
  });
  assert.equal(venueCreditSummary({ kind: "GYM_ACCESS", limit: 2 }, 3).remaining, 0);
  assert.equal(venueCreditSummary({ kind: "GYM_ACCESS", limit: null }, 40).remaining, null);
  assert.ok(venueGymAccess("MEMBERSHIP"));
  assert.ok(!venueGymAccess("SESSION"));
});

test("both callback and business contact inputs require a real-looking number, not blank text", () => {
  for (const input of ["", "  ", "not a phone", "12"])
    assert.equal(contactPhoneSchema.safeParse(input).success, false);
  assert.equal(contactPhoneSchema.parse("+216 12 345 678"), "+21612345678");
});
