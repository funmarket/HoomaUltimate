import assert from "node:assert/strict";
import test from "node:test";
import { RideContactService } from "../apps/api/src/modules/rides/trip/application/ride-contact.service.js";
import { rideContactPhoneSchema } from "../packages/contracts/src/rides.js";

test("a typed number is stored in one international form", () => {
  for (const typed of ["20 123 456", "20-123-456", "+216 20 123 456", "00216 20123456"])
    assert.equal(rideContactPhoneSchema.parse(typed), "+21620123456", typed);
  assert.equal(rideContactPhoneSchema.parse("+33 (6) 12.34.56.78"), "+33612345678");
});

test("text that is not a phone number is refused", () => {
  for (const typed of ["", "123", "call me", "+216 20 123 456 789 012 345", "612345678"])
    assert.equal(rideContactPhoneSchema.safeParse(typed).success, false, typed);
});

const service = (confirmed: [string, string][], typed: [string, string][]) =>
  new RideContactService(
    {
      getOffer: async () => ({
        driverUserId: "driver",
        status: "OPEN",
        departureAt: new Date(),
        passengers: [{ userId: "rider", shared: false }],
      }),
      getRequest: async () => null,
      setOfferPassengerShare: async () => true,
      setRequestPassengerShare: async () => true,
      driverCardPhones: async () => new Map(typed),
    },
    {
      phonesOf: async () => new Map(confirmed),
      findByUserIds: async () => [{ userId: "driver", displayName: "Sami" }],
    },
  );
const driverNumber = async (confirmed: [string, string][], typed: [string, string][]) =>
  (await service(confirmed, typed).forOffer("rider", "offer")).contacts.map((c) => c.phone);

test("an accepted passenger sees the Driver Card number, or the confirmed one when there is one", async () => {
  assert.deepEqual(await driverNumber([], [["driver", "+21620111111"]]), ["+21620111111"]);
  assert.deepEqual(await driverNumber([["driver", "+21620222222"]], [["driver", "+21620111111"]]), [
    "+21620222222",
  ]);
  assert.deepEqual(await driverNumber([], []), []);
});
