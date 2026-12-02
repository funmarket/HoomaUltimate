import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("Pitch booking persistence delegates to quote, create, read and receipt modules", async () => {
  const [facade, projections, quote, create, read, receipt] = await Promise.all([
    source("apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking.repository.ts"),
    source("apps/api/src/modules/pitch/infrastructure/pitch-booking.projections.ts"),
    source("apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking-quote.repository.ts"),
    source("apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking-create.repository.ts"),
    source("apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking-read.repository.ts"),
    source("apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking-receipt.repository.ts"),
  ]);
  assert.match(facade, /class PrismaPitchBookingRepository implements PitchBookingRepository/);
  for (const method of [
    "getQuoteFacts",
    "listConflicts",
    "createBooking",
    "findReadableBooking",
    "listForCustomer",
    "listForPlaceOwner",
    "confirmPaymentReceipt",
  ]) {
    assert.match(facade, new RegExp(`this\\.[\\w]+\\.${method}\\(`));
  }
  assert.match(quote, /async getQuoteFacts\(/);
  assert.match(quote, /async listConflicts\(/);
  assert.match(create, /async createBooking\(/);
  assert.match(read, /async findReadableBooking\(/);
  assert.match(read, /async listForCustomer\(/);
  assert.match(read, /async listForPlaceOwner\(/);
  assert.match(receipt, /async confirmPaymentReceipt\(/);
  assert.match(projections, /function toReadItem\(/);
  assert.match(projections, /function toSummary\(/);
  assert.equal((projections.match(/function toReadItem\(/g) ?? []).length, 1);
});
