import assert from "node:assert/strict";
import test from "node:test";
import { internationalPhone } from "../packages/frontend/src/forms/international-phone.js";

test("a phone number typed nationally is saved in international form", () => {
  assert.equal(internationalPhone("FR", "06 12 34 56 78"), "+33612345678");
  assert.equal(internationalPhone("FR", "+33 (0)6 12 34 56 78"), "+33612345678");
  assert.equal(internationalPhone("IT", "06 1234 5678"), "+390612345678");
  assert.equal(internationalPhone("US", "1 415 555 0100"), "+14155550100");
  assert.equal(internationalPhone("FR", "+216 20 123 456"), "+21620123456");
  assert.equal(internationalPhone("FR", ""), "");
});
