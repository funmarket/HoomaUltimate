-- Existing and new fixtures receive unique share credentials independent of their internal IDs.
ALTER TABLE "OfficiatingPrivateFixture"
  ADD COLUMN "shareToken" TEXT NOT NULL DEFAULT (gen_random_uuid())::text;
CREATE UNIQUE INDEX "OfficiatingPrivateFixture_shareToken_key"
  ON "OfficiatingPrivateFixture"("shareToken");

-- Legacy labels stay local. Only explicitly attested new registrations may reference a User.
ALTER TABLE "OfficiatingPrivateParticipant"
  ADD COLUMN "registeredUserId" TEXT;
CREATE UNIQUE INDEX "OfficiatingPrivateParticipant_fixtureId_registeredUserId_key"
  ON "OfficiatingPrivateParticipant"("fixtureId", "registeredUserId");
CREATE INDEX "OfficiatingPrivateParticipant_registeredUserId_idx"
  ON "OfficiatingPrivateParticipant"("registeredUserId");
ALTER TABLE "OfficiatingPrivateParticipant"
  ADD CONSTRAINT "OfficiatingPrivateParticipant_registeredUserId_fkey"
  FOREIGN KEY ("registeredUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
