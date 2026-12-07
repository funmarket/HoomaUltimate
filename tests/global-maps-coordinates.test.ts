import assert from "node:assert/strict";
import test from "node:test";
import {
  isGeographicCoordinates,
  toGeoJsonPosition,
} from "../packages/contracts/src/geolocation/coordinates.ts";

test("accepts ordinary coordinates, zero, and inclusive latitude and longitude limits", () => {
  for (const point of [
    { latitude: 36.8065, longitude: 10.1815 },
    { latitude: 0, longitude: 0 },
    { latitude: 0, longitude: 180 },
    { latitude: 90, longitude: 0 },
    { latitude: -90, longitude: -180 },
    { latitude: 90, longitude: 180 },
  ]) {
    assert.equal(isGeographicCoordinates(point), true, JSON.stringify(point));
  }
});

test("rejects either axis outside its own bounds", () => {
  for (const point of [
    { latitude: -90.000001, longitude: 0 },
    { latitude: 90.000001, longitude: 0 },
    { latitude: 0, longitude: -180.000001 },
    { latitude: 0, longitude: 180.000001 },
    { latitude: 140, longitude: 36 },
  ]) {
    assert.equal(isGeographicCoordinates(point), false, JSON.stringify(point));
  }
});

test("rejects non-finite values and invalid runtime types on either axis", () => {
  for (const value of [NaN, Infinity, -Infinity, "0", true, 0n, null, undefined, {}]) {
    assert.equal(isGeographicCoordinates({ latitude: value, longitude: 0 }), false, String(value));
    assert.equal(isGeographicCoordinates({ latitude: 0, longitude: value }), false, String(value));
  }
});

test("rejects missing and incomplete pairs and unlabeled inputs", () => {
  for (const value of [undefined, null, 0, "0,0", {}, { latitude: 0 }, { longitude: 0 }, [0, 0]]) {
    assert.equal(isGeographicCoordinates(value), false);
  }
});

test("converts named coordinates to GeoJSON longitude-first order without rounding", () => {
  const point: unknown = { latitude: -36.80651234567891, longitude: 140.1815123456789 };
  assert.ok(isGeographicCoordinates(point));
  assert.deepEqual(toGeoJsonPosition(point), [140.1815123456789, -36.80651234567891]);
  assert.deepEqual(toGeoJsonPosition({ latitude: 0, longitude: 0 }), [0, 0]);
});
