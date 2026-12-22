CREATE TABLE "ArchivedPlayTotals" (
    "userId" TEXT NOT NULL,
    "attended" INTEGER NOT NULL DEFAULT 0,
    "noShows" INTEGER NOT NULL DEFAULT 0,
    "gamesOrganized" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ArchivedPlayTotals_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "ArchivedPlayTotals_nonnegative" CHECK ("attended" >= 0 AND "noShows" >= 0 AND "gamesOrganized" >= 0),
    CONSTRAINT "ArchivedPlayTotals_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ArchivedRideDriverActivity" (
    "userId" TEXT NOT NULL,
    CONSTRAINT "ArchivedRideDriverActivity_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "ArchivedRideDriverActivity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
