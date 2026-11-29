import assert from "node:assert/strict";
import test from "node:test";
import {
  fundraiserContributionCreateSchema,
  fundraiserCreateSchema,
  fundraiserCryptoDestinationSchema,
} from "@hooma/contracts/fundraising";

const campaign = {
  publisher: {},
  audience: { scope: "PUBLIC" },
  category: "EQUIPMENT_GEAR",
  title: "New training equipment",
  summary: "Help our community replace worn training equipment.",
  description: "Our shared training equipment has reached the end of its life.",
  goalAmountMinor: 125000,
  currency: "TND",
  deadline: null,
};

test("Fundraising accepts a complete Cash and Crypto campaign without checkout fields", () => {
  const parsed = fundraiserCreateSchema.parse(campaign);
  assert.equal(parsed.category, "EQUIPMENT_GEAR");
  assert.equal(parsed.currency, "TND");
  assert.equal(parsed.audience.scope, "PUBLIC");
  assert.throws(() => fundraiserCreateSchema.parse({ ...campaign, paymentIntentId: "pi_fake" }));
});

test("Fundraising publisher and campaign values stay bounded and valid", () => {
  assert.throws(() =>
    fundraiserCreateSchema.parse({
      ...campaign,
      publisher: { publisherCommunityId: "community-1", publisherTeamId: "team-1" },
    }),
  );
  assert.throws(() => fundraiserCreateSchema.parse({ ...campaign, goalAmountMinor: 0 }));
  assert.throws(() => fundraiserCreateSchema.parse({ ...campaign, currency: "BTC" }));
});

test("Crypto destination exposes public coordinates and rejects wallet secrets", () => {
  assert.deepEqual(
    fundraiserCryptoDestinationSchema.parse({
      network: "Polygon",
      tokenCode: "USDC",
      address: "0x1234567890abcdef",
      memo: null,
    }),
    { network: "Polygon", tokenCode: "USDC", address: "0x1234567890abcdef", memo: null },
  );
  assert.throws(() =>
    fundraiserCryptoDestinationSchema.parse({
      network: "Polygon",
      tokenCode: "USDC",
      address: "0x1234567890abcdef",
      memo: null,
      privateKey: "never-accept",
    }),
  );
  assert.throws(() =>
    fundraiserCryptoDestinationSchema.parse({
      network: "Polygon",
      tokenCode: "USDC",
      address: "",
      memo: null,
    }),
  );
});

test("Contribution intent is idempotent-shaped and only allows manual Cash or Crypto", () => {
  const input = {
    method: "CRYPTO",
    amountMinor: 2500,
    visibility: "ANONYMOUS",
    idempotencyKey: "e97f4d1e-cc67-4b57-9154-bf2a8db58b21",
    cryptoReference: "0xabcdef123456",
  };
  assert.equal(fundraiserContributionCreateSchema.parse(input).method, "CRYPTO");
  assert.throws(() => fundraiserContributionCreateSchema.parse({ ...input, method: "CARD" }));
  assert.throws(() => fundraiserContributionCreateSchema.parse({ ...input, amountMinor: -1 }));
  assert.throws(() =>
    fundraiserContributionCreateSchema.parse({ ...input, seedPhrase: "never-accept" }),
  );
});
