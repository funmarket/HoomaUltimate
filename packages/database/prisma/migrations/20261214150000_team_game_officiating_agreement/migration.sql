ALTER TYPE "TeamGameStatus" ADD VALUE 'ABANDONED';

CREATE TABLE "TeamGameOfficiatingAgreement" (
    "gameId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "refereeUserId" TEXT NOT NULL,
    "reviewerUserId" TEXT NOT NULL,
    "homeApprovedBy" TEXT,
    "awayApprovedBy" TEXT,
    "homeReadyDigest" TEXT,
    "awayReadyDigest" TEXT,
    "frozenRoster" JSONB,
    "replacementReviewerId" TEXT,
    "replacementProposedBy" TEXT,
    "replacementSide" "TeamGameSide",
    "abandonmentRequestedBy" TEXT,
    "abandonmentRequestReason" TEXT,
    "abandonedBy" TEXT,
    "abandonmentReason" TEXT,
    "abandonedAt" TIMESTAMP(3),

    CONSTRAINT "TeamGameOfficiatingAgreement_pkey" PRIMARY KEY ("gameId"),
    CONSTRAINT "TeamGameOfficiatingAgreement_distinct_officials" CHECK ("refereeUserId" <> "reviewerUserId"),
    CONSTRAINT "TeamGameOfficiatingAgreement_distinct_coaches" CHECK ("homeApprovedBy" <> "awayApprovedBy"),
    CONSTRAINT "TeamGameOfficiatingAgreement_replacement_shape" CHECK (
        num_nonnulls("replacementReviewerId", "replacementProposedBy", "replacementSide") IN (0, 3)
    ),
    CONSTRAINT "TeamGameOfficiatingAgreement_abandonment_shape" CHECK (
        num_nonnulls("abandonmentRequestedBy", "abandonmentRequestReason") IN (0, 2)
        AND num_nonnulls("abandonedBy", "abandonmentReason", "abandonedAt") IN (0, 3)
        AND ("abandonedAt" IS NULL OR ("frozenRoster" IS NOT NULL AND "abandonmentRequestedBy" IS NOT NULL))
    )
);

ALTER TABLE "TeamGameOfficiatingAgreement" ADD CONSTRAINT "TeamGameOfficiatingAgreement_gameId_fkey"
    FOREIGN KEY ("gameId") REFERENCES "TeamGame"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
