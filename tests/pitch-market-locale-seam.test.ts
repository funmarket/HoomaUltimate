import assert from "node:assert/strict";
import test from "node:test";
import {
  SUPPORTED_CASH_CURRENCIES,
  currencyMinorUnitExponent,
  isCashCurrency,
} from "../packages/contracts/src/money.js";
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

