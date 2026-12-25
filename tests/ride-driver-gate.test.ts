import assert from "node:assert/strict";
import test from "node:test";
import { createRideDriverGate } from "../apps/api/src/modules/rides/trip/http/ride-contact.routes.js";

const run = (cards: () => Promise<void>, phone: () => Promise<void>, phoneEnabled: boolean) =>
  new Promise<unknown>((resolve) => {
    const gate = createRideDriverGate(
      { requireDriverCard: cards },
      { requireDriverPhone: phone },
      () => phoneEnabled,
    );
    gate({ auth: { userId: "driver" } } as never, {} as never, (error?: unknown) => resolve(error));
  });

test("the Driver Card is required even while phone verification is not set up", async () => {
  const missing = new Error("card");
  let asked = 0;
  const phone = async () => void asked++;
  assert.equal(await run(async () => Promise.reject(missing), phone, false), missing);
  assert.equal(await run(async () => undefined, phone, false), undefined);
  assert.equal(asked, 0);
  assert.equal(await run(async () => undefined, phone, true), undefined);
  assert.equal(asked, 1);
});
