import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "@hooma/database";
import type { VenuePlace, VenueResource } from "@hooma/contracts/venues";
import type { VenuePlacesReader } from "../apps/api/src/modules/places/boundary/venue-places.reader.js";
import { listPlaceResources } from "../apps/api/src/modules/venues/infrastructure/venue-management.persistence.js";

const own: VenueResource = { id: "court-one", name: "Court one", capacity: 4, exclusive: true };
const shared: VenueResource = { id: "court-two", name: "Court two", capacity: 6, exclusive: false };
const draft: VenueResource = {
  id: "draft-court",
  name: "Draft court",
  capacity: 4,
  exclusive: true,
};

function fixture(user: string) {
  const rows = [
    {
      id: "listing-one",
      placeId: "place-one",
      published: true,
      publisherUserId: "owner",
      hasBookings: false,
      details: { resources: [own, shared] },
    },
    {
      id: "listing-two",
      placeId: "place-one",
      published: false,
      publisherUserId: "owner",
      hasBookings: true,
      details: { resources: [shared] },
    },
    {
      id: "listing-three",
      placeId: "other-place",
      published: true,
      publisherUserId: "other",
      hasBookings: false,
      details: { resources: [own] },
    },
    {
      id: "private-draft",
      placeId: "place-one",
      published: false,
      publisherUserId: "other",
      hasBookings: false,
      details: { resources: [draft] },
    },
  ];
  const ownerWhere = { id: "place-one" };
  const places = {
    eligibleWhere: (owner?: string | true) => (owner === "owner" ? ownerWhere : {}),
    draftWhere: (submitterId: string) => ({
      suggestedByUserId: submitterId,
      venueRegistration: true,
    }),
    activeOwnerIds: async () => ["owner"],
    list: async () => [{ id: "place-one" } as VenuePlace],
  } as unknown as VenuePlacesReader;
  const tx = {
    venueListing: {
      count: async ({ where }: { where: Prisma.VenueListingWhereInput }) => {
        assert.deepEqual(where, {
          id: "listing-one",
          kind: "CLASS",
          AND: [
            {
              OR: [
                { kind: "CLASS", publisherUserId: user },
                { published: false, publisherUserId: user, place: { is: places.draftWhere(user) } },
                { kind: { in: ["RENTAL", "GYM"] }, place: { is: places.eligibleWhere(user) } },
              ],
            },
          ],
        });
        return user === "owner" ? 1 : 0;
      },
      findMany: async ({
        where,
      }: {
        where: { placeId: string; id?: { not: string }; OR: unknown[] };
      }) => {
        assert.deepEqual(where.OR, [
          { published: true, kind: { not: "CLASS" } },
          { published: true, hostApproval: "APPROVED" },
          { publisherUserId: user },
          { bookings: { some: {} } },
        ]);
        return rows.filter(
          (row) =>
            row.placeId === where.placeId &&
            row.id !== where.id?.not &&
            (row.published || row.publisherUserId === user || row.hasBookings),
        );
      },
    },
  } as unknown as Prisma.TransactionClient;
  return { tx, places };
}

test("resource reuse excludes only the authorized edited listing, retaining shared resources", async () => {
  const { tx, places } = fixture("owner");
  assert.deepEqual(
    (await listPlaceResources(tx, places, "owner", "place-one", "CLASS")).resources,
    [own, shared],
  );
  assert.deepEqual(
    (await listPlaceResources(tx, places, "owner", "place-one", "CLASS", "listing-one")).resources,
    [shared],
  );
});

test("another publisher cannot hide a listing from the resource lookup", async () => {
  const { tx, places } = fixture("other");
  await assert.rejects(
    () => listPlaceResources(tx, places, "other", "place-one", "CLASS", "listing-one"),
    /Venue listing not found/,
  );
});

test("unpublished drafts remain private, while booked and published resources remain reusable", async () => {
  const owner = fixture("owner");
  const other = fixture("other");
  assert.deepEqual(
    (await listPlaceResources(owner.tx, owner.places, "owner", "place-one", "CLASS")).resources,
    [own, shared],
  );
  assert.deepEqual(
    (await listPlaceResources(other.tx, other.places, "other", "place-one", "CLASS")).resources,
    [own, shared, draft],
  );
});
