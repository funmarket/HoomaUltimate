-- Physical listings share a reservation scope owned by their canonical Place.
UPDATE "VenueBooking" AS booking
SET "resourceKey" = 'venue-place:' || listing."placeId"
FROM "VenueListing" AS listing
WHERE booking."listingId" = listing."id" AND listing."placeId" IS NOT NULL;
