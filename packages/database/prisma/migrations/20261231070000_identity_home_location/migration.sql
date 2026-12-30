CREATE TABLE "UserHomeLocation" (
    "userId" TEXT NOT NULL,
    "countryCode" VARCHAR(2) NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    CONSTRAINT "UserHomeLocation_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "UserHomeLocation_userId_fkey" FOREIGN KEY ("userId")
        REFERENCES "UserPresentation"("userId") ON DELETE CASCADE ON UPDATE CASCADE
);
