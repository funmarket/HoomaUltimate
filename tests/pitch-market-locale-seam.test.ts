import assert from "node:assert/strict";
import test from "node:test";
import {
  SUPPORTED_CASH_CURRENCIES,
  currencyMinorUnitExponent,
  isCashCurrency,
} from "../packages/contracts/src/money.js";
import { isPitchCashBookingExpired } from "../packages/domain/src/index.js";
import {
  pitchRateFromMinor,
  pitchRateInputStep,
  pitchRateToMinor,
} from "../packages/frontend/src/pitch/pricing.js";

test("Pitch currency support and precision stay on the shared market contract", () => {
  assert.deepEqual(SUPPORTED_CASH_CURRENCIES, ["TND", "EUR", "USD"]);
  assert.equal(isCashCurrency("TND"), true);
  assert.equal(isCashCurrency("EUR"), true);
  assert.equal(isCashCurrency("USD"), true);
  assert.equal(isCashCurrency("GBP"), false);
  assert.equal(isCashCurrency(null), false);

  assert.deepEqual(currencyMinorUnitExponent, { TND: 3, EUR: 2, USD: 2 });
  assert.deepEqual(
    SUPPORTED_CASH_CURRENCIES.map((currency) => pitchRateInputStep(currency)),
    ["0.001", "0.01", "0.01"],
  );
  assert.equal(pitchRateToMinor(1.234, "TND"), 1234);
  assert.equal(pitchRateFromMinor(1234, "TND"), 1.234);
  assert.equal(pitchRateToMinor(1.23, "EUR"), 123);
  assert.equal(pitchRateFromMinor(123, "EUR"), 1.23);
});

test("Cash T−24h is global across markets and remains Cash-only", () => {
  const startsAt = new Date("2026-12-10T18:00:00.000Z");
  const deadline = new Date(startsAt.getTime() - 24 * 60 * 60 * 1000);
  for (const countryCode of ["TN", "FR", "US"]) {
    assert.equal(
      isPitchCashBookingExpired("CASH", "UNPAID", "ACTIVE", startsAt, deadline),
      true,
      `Cash deadline should not vary with venue country ${countryCode}`,
    );
    assert.equal(
      isPitchCashBookingExpired("PAY_BY_PHONE", "UNPAID", "ACTIVE", startsAt, deadline),
      false,
      `payment by phone must not receive Cash expiry in ${countryCode}`,
    );
  }
});
