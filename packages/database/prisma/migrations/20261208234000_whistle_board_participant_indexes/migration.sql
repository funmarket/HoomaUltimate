-- Index the participant positions already present in canonical Whistle pair keys.
-- A leading participant equality followed by a UTC-day range avoids reading other users' activity.
CREATE INDEX "WhistleMetadata_direct_left_created_idx"
ON "WhistleMetadata" (split_part("contextId", ':', 1), "createdAt")
WHERE "contextType" = 'USER_DIRECT';

CREATE INDEX "WhistleMetadata_direct_right_created_idx"
ON "WhistleMetadata" (split_part("contextId", ':', 2), "createdAt")
WHERE "contextType" = 'USER_DIRECT';

CREATE INDEX "WhistleMetadata_gamer_left_created_idx"
ON "WhistleMetadata" (split_part("contextId", ':', 2), "createdAt")
WHERE "contextType" = 'GAMER_DIRECT';

CREATE INDEX "WhistleMetadata_gamer_right_created_idx"
ON "WhistleMetadata" (split_part("contextId", ':', 3), "createdAt")
WHERE "contextType" = 'GAMER_DIRECT';
