import assert from "node:assert/strict";
import test from "node:test";
import {
  venueAfterAddressEdit,
  venueAfterPinConfirm,
  type ManualVenue,
} from "../packages/frontend/src/events/play-manual-venue.ts";

const typed: ManualVenue = { name: "Municipal field", address: "typed street, Tunis", pin: null };

test("a search selection fills the address and the pin together", () => {
  const next = venueAfterPinConfirm(
    typed,
    { latitude: 36.80651234, longitude: 10.18150987 },
    "  Avenue Habib Bourguiba, Tunis  ",
  );
  assert.equal(next.address, "Avenue Habib Bourguiba, Tunis");
  assert.deepEqual(next.pin, { latitude: 36.8065123, longitude: 10.1815099 });
  assert.equal(next.name, "Municipal field");
});

test("a map tap with no lookup keeps the typed address and sets the pin", () => {
  const next = venueAfterPinConfirm(typed, { latitude: 36.81, longitude: 10.18 }, "   ");
  assert.equal(next.address, "typed street, Tunis");
  assert.deepEqual(next.pin, { latitude: 36.81, longitude: 10.18 });
});

test("a manual address edit clears the old pin at once", () => {
  const pinned: ManualVenue = { ...typed, pin: { latitude: 36.81, longitude: 10.18 } };
  const edited = venueAfterAddressEdit(pinned, "Rue de Marseille");
  assert.equal(edited.pin, null);
  assert.equal(edited.address, "Rue de Marseille");
  assert.equal(edited.name, "Municipal field");
});

test("a pin placed with no address keeps its point while the organizer types one", () => {
  const empty: ManualVenue = { name: "", address: "", pin: null };
  const tapped = venueAfterPinConfirm(empty, { latitude: 36.81, longitude: 10.18 }, "");
  const named = venueAfterAddressEdit(venueAfterAddressEdit(tapped, "R"), "Rue");
  assert.deepEqual(named.pin, { latitude: 36.81, longitude: 10.18 });
  const described = venueAfterPinConfirm(named, { latitude: 36.81, longitude: 10.18 }, "Rue 1");
  assert.equal(venueAfterAddressEdit(described, "Rue 2").pin, null);
});

test("a pin alone is a complete location: its coordinates stand in until a label arrives", () => {
  const empty: ManualVenue = { name: "", address: "", pin: null };
  const tapped = venueAfterPinConfirm(empty, { latitude: 36.8, longitude: 10.18 }, "");
  assert.equal(tapped.address, "36.80000, 10.18000");
  const moved = venueAfterPinConfirm(tapped, { latitude: 36.9, longitude: 10.2 }, "");
  assert.equal(moved.address, "36.90000, 10.20000");
});

test("structured map results fill geography and a new address clears it", () => {
  const candidate = {
    label: "Stadium, Prizren",
    latitude: 42.2,
    longitude: 20.7,
    external: {
      provider: "openstreetmap" as const,
      address: { locality: "Prizren", countryCode: "XK" as const },
    },
  };
  const confirmed = venueAfterPinConfirm(
    { name: "", address: "", pin: null },
    candidate,
    candidate.label,
    candidate,
  );
  assert.equal(confirmed.city, "Prizren");
  assert.equal(confirmed.countryCode, "XK");
  assert.equal(venueAfterAddressEdit(confirmed, "A different venue").countryCode, null);
  assert.equal(venueAfterAddressEdit(confirmed, "A different venue").city, null);
});

test("an unlabeled new map point never inherits geography from a previous manual address", () => {
  const previous: ManualVenue = {
    ...typed,
    city: "Tunis",
    countryCode: "TN",
  };
  const selected = venueAfterPinConfirm(previous, { latitude: 48.85, longitude: 2.35 }, "");
  assert.equal(selected.city, null);
  assert.equal(selected.countryCode, null);
  assert.deepEqual(selected.pin, { latitude: 48.85, longitude: 2.35 });
  const resolved = venueAfterPinConfirm(selected, selected.pin!, "Paris", {
    label: "Paris",
    latitude: 48.85,
    longitude: 2.35,
    external: {
      provider: "openstreetmap",
      names: {},
      address: { locality: "Paris", countryCode: "FR" },
    },
  });
  assert.equal(resolved.city, "Paris");
  assert.equal(resolved.countryCode, "FR");
});
