-- Add private standalone owner context without rewriting existing match or event rows.
CREATE TYPE "OfficiatingPrivateParticipantRole" AS ENUM ('STARTER', 'BENCH');

CREATE TABLE "OfficiatingPrivateFixture" (
  "id" TEXT PRIMARY KEY,
  "ownerUserId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "homeName" TEXT NOT NULL,
  "awayName" TEXT NOT NULL,
  "scheduledAt" TIMESTAMP(3),
  "consentedAt" TIMESTAMP(3) NOT NULL,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OfficiatingPrivateFixture_names_check" CHECK (
    length(btrim("homeName")) > 0 AND length(btrim("awayName")) > 0
  )
);
CREATE INDEX "OfficiatingPrivateFixture_ownerUserId_createdAt_idx"
  ON "OfficiatingPrivateFixture"("ownerUserId", "createdAt");

CREATE TABLE "OfficiatingPrivateParticipant" (
  "id" TEXT PRIMARY KEY,
  "fixtureId" TEXT NOT NULL REFERENCES "OfficiatingPrivateFixture"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "side" "OfficiatingSide" NOT NULL,
  "role" "OfficiatingPrivateParticipantRole" NOT NULL,
  "number" INTEGER NOT NULL,
  "nickname" TEXT,
  CONSTRAINT "OfficiatingPrivateParticipant_number_check" CHECK ("number" BETWEEN 1 AND 999),
  CONSTRAINT "OfficiatingPrivateParticipant_fixtureId_side_number_key" UNIQUE ("fixtureId", "side", "number")
);

ALTER TABLE "OfficiatingMatch" ADD COLUMN "privateFixtureId" TEXT;
CREATE UNIQUE INDEX "OfficiatingMatch_privateFixtureId_key" ON "OfficiatingMatch"("privateFixtureId");
ALTER TABLE "OfficiatingMatch" ADD CONSTRAINT "OfficiatingMatch_privateFixtureId_fkey"
  FOREIGN KEY ("privateFixtureId") REFERENCES "OfficiatingPrivateFixture"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OfficiatingMatch" DROP CONSTRAINT "OfficiatingMatch_context_check";
ALTER TABLE "OfficiatingMatch" ADD CONSTRAINT "OfficiatingMatch_context_check"
  CHECK (num_nonnulls("tournamentMatchId", "teamGameId", "privateFixtureId") = 1);

ALTER TABLE "OfficiatingEvent"
  ADD COLUMN "externalPlayerId" TEXT,
  ADD COLUMN "externalIncomingId" TEXT,
  ADD COLUMN "externalAssistId" TEXT;
ALTER TABLE "OfficiatingEvent"
  ADD CONSTRAINT "OfficiatingEvent_externalPlayerId_fkey" FOREIGN KEY ("externalPlayerId")
    REFERENCES "OfficiatingPrivateParticipant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "OfficiatingEvent_externalIncomingId_fkey" FOREIGN KEY ("externalIncomingId")
    REFERENCES "OfficiatingPrivateParticipant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "OfficiatingEvent_externalAssistId_fkey" FOREIGN KEY ("externalAssistId")
    REFERENCES "OfficiatingPrivateParticipant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "OfficiatingEvent_external_kind_check" CHECK (
    ("kind" = 'SUB' OR "externalIncomingId" IS NULL)
    AND ("kind" = 'GOAL' OR "externalAssistId" IS NULL)
  );

-- A private participant cannot be attached to another fixture, and a private event cannot reference a User
-- as its player. The registered recorder remains a real User in every context.
CREATE FUNCTION "officiating_private_event_scope"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE private_id TEXT;
BEGIN
  SELECT "privateFixtureId" INTO private_id FROM "OfficiatingMatch" WHERE id = NEW."officiatingMatchId";
  IF private_id IS NULL THEN
    IF num_nonnulls(NEW."externalPlayerId", NEW."externalIncomingId", NEW."externalAssistId") <> 0 THEN
      RAISE EXCEPTION 'External attribution requires a private fixture' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF num_nonnulls(NEW."playerUserId", NEW."incomingUserId", NEW."assistUserId") <> 0 THEN
      RAISE EXCEPTION 'Private attribution must use fixture-local participants' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (
      SELECT 1 FROM unnest(ARRAY[NEW."externalPlayerId", NEW."externalIncomingId", NEW."externalAssistId"]) AS refs(id)
      WHERE refs.id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "OfficiatingPrivateParticipant" p WHERE p.id = refs.id AND p."fixtureId" = private_id
      )
    ) THEN
      RAISE EXCEPTION 'Participant belongs to another fixture' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "OfficiatingEvent_private_scope"
  BEFORE INSERT OR UPDATE OF "officiatingMatchId", "playerUserId", "incomingUserId", "assistUserId",
    "externalPlayerId", "externalIncomingId", "externalAssistId" ON "OfficiatingEvent"
  FOR EACH ROW EXECUTE FUNCTION "officiating_private_event_scope"();
