import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";

import {
  VENUE_ACTIVITY_CATALOG,
  VENUE_ACTIVITY_CATEGORIES,
  VENUE_AMENITIES,
  VENUE_CUSTOM_ACTIVITY_FIELDS,
  VENUE_PAYMENT_METHOD_LABELS,
  VENUE_SALE_UNITS,
} from "../packages/contracts/src/venues-catalog.js";
import arabicLabels from "../packages/ui/src/i18n/catalogs/ar/venue-labels.js";

const activitiesById = new Map(VENUE_ACTIVITY_CATALOG.map((activity) => [activity.id, activity]));

function activity(id: string) {
  const definition = activitiesById.get(id);
  ok(definition, id);
  return definition;
}

function field(activityId: string, fieldId: string) {
  const definition = activity(activityId).fields.find((item) => item.id === fieldId);
  ok(definition, fieldId);
  return definition;
}

test("Venues & Classes catalogue preserves the approved activity breadth and stable IDs", () => {
  equal(activitiesById.size, 319);
  equal(VENUE_ACTIVITY_CATALOG.filter(({ kind }) => kind === "RENTAL").length, 141);
  equal(VENUE_ACTIVITY_CATALOG.filter(({ kind }) => kind === "CLASS").length, 113);
  equal(
    VENUE_ACTIVITY_CATALOG.filter(({ kind, gymProgramOnly }) => kind === "GYM" && !gymProgramOnly)
      .length,
    36,
  );
  equal(VENUE_ACTIVITY_CATALOG.filter(({ gymProgram }) => gymProgram).length, 34);
  for (const entry of VENUE_ACTIVITY_CATALOG) {
    ok(entry.id.startsWith(entry.kind.toLowerCase() + "-"));
    ok(VENUE_ACTIVITY_CATEGORIES[entry.category]);
    equal(new Set(entry.fields.map(({ id }) => id)).size, entry.fields.length, entry.id);
    for (const unit of [...entry.saleUnits, ...(entry.workshopSaleUnits ?? [])]) {
      ok(Object.hasOwn(VENUE_SALE_UNITS, unit), entry.id + " " + unit);
    }
  }
});

test("Pétanque, Grappling and fencing have distinct sport capabilities", () => {
  const boules = activity("rental-petanque-boules");
  equal(boules.label, "Pétanque");
  ok(boules.aliases?.some((alias) => alias.includes("cochonnet")));
  deepStrictEqual(field(boules.id, "terrain").options, [
    "Gravel",
    "Compacted sand",
    "Crushed stone",
    "Other",
  ]);
  ok(field("rental-bocce", "terrain").options?.includes("Shell blend"));
  deepStrictEqual(field(boules.id, "play-formats").options, ["Singles", "Doubles", "Triples"]);
  equal(field(boules.id, "jack-cochonnet-included").type, "boolean");

  deepStrictEqual(field("class-grappling-lesson", "disciplines-offered").options, ["Gi", "No-Gi"]);
  ok(activity("class-grappling-lesson").suggestedExtras.includes("Rash guard"));
  deepStrictEqual(field("rental-karate", "disciplines-offered").options, ["Kata", "Kumite"]);
  deepStrictEqual(field("rental-sport-fencing", "weapons-supported").options, [
    "Foil",
    "Épée",
    "Sabre",
  ]);
});

test("Gym programs, class variants and custom activities keep their own facility choices", () => {
  equal(activity("gym-crossfit").gymProgramOnly, undefined);
  equal(activity("gym-aqua-aerobics").gymProgramOnly, true);
  equal(activity("gym-bodypump").optionalProgram, true);
  equal(field("gym-aqua-aerobics", "water-depth-m").max, 10);
  deepStrictEqual(field("gym-commercial-gym", "access-from").appliesWhen, {
    field: "access-window",
    equals: "Off-peak",
  });
  deepStrictEqual(field("gym-commercial-gym", "visits-per-pack").appliesWhen, {
    unit: "MULTI_ENTRY_PACK",
  });

  ok(activity("class-zumba-kids").aliases?.includes("Kids Zumba"));
  deepStrictEqual(field("class-zumba-kids", "age-bands").options, ["4–6", "7–11", "12–15"]);
  equal(field("class-aqua-zumba", "pool-lift-available").type, "boolean");
  equal(field("class-step-aerobics", "step-platforms-included").type, "boolean");
  ok(activity("class-hot-yoga").workshopSaleUnits?.includes("MULTI_DAY"));
  equal(field("class-hot-yoga", "camp-days").required, true);

  for (const fields of Object.values(VENUE_CUSTOM_ACTIVITY_FIELDS)) {
    ok(fields.some(({ id, options }) => id === "facility-setting" && options?.includes("Mixed")));
  }
});

test("Arabic labels cover all activities, amenities and payment methods", () => {
  const labels = [
    ...VENUE_ACTIVITY_CATALOG.map(({ label }) => label),
    ...VENUE_AMENITIES,
    ...Object.values(VENUE_PAYMENT_METHOD_LABELS),
  ];
  for (const label of labels) {
    ok(Object.hasOwn(arabicLabels, label.replaceAll(".", "~")), label);
  }
});
