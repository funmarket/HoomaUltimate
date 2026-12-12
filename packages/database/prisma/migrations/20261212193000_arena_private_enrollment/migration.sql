CREATE TABLE "ArenaEnrollment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nickname" TEXT,
    "consentedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawnAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ArenaEnrollment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ArenaEnrollmentSport" (
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "sport" "AthletesSport" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArenaEnrollmentSport_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ArenaEnrollment_userId_key" ON "ArenaEnrollment"("userId");
CREATE UNIQUE INDEX "ArenaEnrollmentSport_enrollmentId_sport_key" ON "ArenaEnrollmentSport"("enrollmentId", "sport");

ALTER TABLE "ArenaEnrollment"
    ADD CONSTRAINT "ArenaEnrollment_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ArenaEnrollmentSport"
    ADD CONSTRAINT "ArenaEnrollmentSport_enrollmentId_fkey"
    FOREIGN KEY ("enrollmentId") REFERENCES "ArenaEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
