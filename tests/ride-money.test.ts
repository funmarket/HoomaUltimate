import assert from "node:assert/strict";
import test from "node:test";
import {
  amountToMinorUnits,
  minorUnitsToAmountLabel,
} from "../packages/frontend/src/rides/ride-money.ts";
import { RideInputError } from "../packages/frontend/src/rides/ride-input-error.ts";

test("Ride money conversion uses currency exponent without floating point rounding", () => {
  assert.equal(amountToMinorUnits("10", "TND"), 10000);
  assert.equal(amountToMinorUnits("10.5", "TND"), 10500);
  assert.equal(amountToMinorUnits("10.500", "TND"), 10500);
  assert.equal(amountToMinorUnits("8", "EUR"), 800);
  assert.equal(minorUnitsToAmountLabel(10500, "TND"), "10.5 TND");
  assert.equal(minorUnitsToAmountLabel(800, "EUR"), "8 EUR");
});

test("Ride money display requires governed cash currency", () => {
  assert.equal(minorUnitsToAmountLabel(1000, "TND"), "1 TND");
  assert.equal(minorUnitsToAmountLabel(1000, "EUR"), "10 EUR");
  assert.equal(minorUnitsToAmountLabel(1000, "USD"), "10 USD");
});

test("Ride money conversion rejects malformed or unsupported amounts", () => {
  assert.throws(() => amountToMinorUnits("0", "TND"), { messageKey: "rideAmountNotPositive" });
  assert.throws(() => amountToMinorUnits("-1", "TND"), { messageKey: "rideAmountInvalid" });
  assert.throws(() => amountToMinorUnits("abc", "TND"), { messageKey: "rideAmountInvalid" });
  assert.throws(() => amountToMinorUnits("1.2345", "TND"), {
    messageKey: "rideAmountDecimals",
    variables: { places: 3, currency: "TND" },
  });
  assert.throws(() => amountToMinorUnits("1.234", "EUR"), {
    messageKey: "rideAmountDecimals",
    variables: { places: 2, currency: "EUR" },
  });
  assert.throws(() => amountToMinorUnits("99999999999999999999", "TND"), {
    messageKey: "rideAmountTooLarge",
  });
  assert.throws(() => amountToMinorUnits("0", "TND"), RideInputError);
});

test("Ride input errors carry catalog keys and are present in every Ride locale", async () => {
  const locales = ["en", "ar", "de", "es", "fr", "it", "pt-BR"] as const;
  const keys = [
    "rideAmountInvalid",
    "rideAmountDecimals",
    "rideAmountNotPositive",
    "rideAmountTooLarge",
    "rideAudienceReplaceRequired",
  ];
  for (const locale of locales) {
    const catalog = (await import(
      `../packages/ui/src/i18n/catalogs/${locale}/ride.ts`
    )) as { default: Record<string, string> };
    for (const key of keys) {
      assert.equal(typeof catalog.default[key], "string", `${locale} is missing ${key}`);
    }
  }
  const error = new RideInputError("rideAmountDecimals", { places: 2, currency: "EUR" });
  assert.equal(error.messageKey, "rideAmountDecimals");
  assert.deepEqual(error.variables, { places: 2, currency: "EUR" });
  assert.ok(error instanceof Error);
});
