import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const schema = new URL("../packages/database/prisma/fundraising.prisma", import.meta.url);
const migration = new URL(
  "../packages/database/prisma/migrations/20261129140000_fundraising_domain/migration.sql",
  import.meta.url,
);

test("Fundraising owns campaign, destination, contribution, audit, update and cover persistence", async () => {
  const source = await readFile(schema, "utf8");
  for (const model of [
    "Fundraiser",
    "FundraiserCryptoDestination",
    "FundraiserContribution",
    "FundraiserContributionEvent",
    "FundraiserUpdate",
    "FundraiserMedia",
  ]) {
    assert.match(source, new RegExp(`model ${model}\\s*\\{`));
  }
  assert.match(source, /@@unique\(\[fundraiserId, supporterUserId, idempotencyKey\]\)/);
  assert.match(source, /@@index\(\[fundraiserId, status, createdAt\]\)/);
});

test("Fundraising migration enforces bounded ownership and one-way confirmed progress inputs", async () => {
  const source = await readFile(migration, "utf8");
  assert.match(source, /CREATE TABLE "FundraiserContributionEvent"/);
  assert.match(
    source,
    /CREATE UNIQUE INDEX "FundraiserContribution_idempotency_key" ON "FundraiserContribution"\("fundraiserId", "supporterUserId", "idempotencyKey"\)/,
  );
  assert.match(source, /CHECK \("goalAmountMinor" > 0\)/);
  assert.match(source, /CHECK \("amountMinor" > 0\)/);
  assert.match(source, /CHECK \(\("publisherCommunityId" IS NOT NULL\)::int/);
  assert.doesNotMatch(source, /paymentIntent|checkoutSession|cardToken/i);
});
