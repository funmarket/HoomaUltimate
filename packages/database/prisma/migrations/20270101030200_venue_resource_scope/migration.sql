UPDATE "VenueBooking" AS booking
SET "resourceKey" = 'venue-place:' || listing."placeId" || ':' || (offer.value->>'resourceId')
FROM "VenueListing" AS listing
CROSS JOIN LATERAL jsonb_array_elements(listing.details->'options') AS offer(value)
WHERE booking."listingId" = listing.id AND listing."placeId" IS NOT NULL
  AND offer.value->>'id' = booking.details->>'optionId'
  AND booking."resourceKey" = 'venue-place:' || listing."placeId";
