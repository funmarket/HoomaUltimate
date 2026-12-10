-- CreateTable
CREATE TABLE "TeamGameChatRoom" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "opensAt" TIMESTAMP(3) NOT NULL,
    "closesAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamGameChatRoom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamGameChatMessage" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamGameChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TeamGameChatRoom_gameId_key" ON "TeamGameChatRoom"("gameId");

-- CreateIndex
CREATE INDEX "TeamGameChatRoom_closesAt_idx" ON "TeamGameChatRoom"("closesAt");

-- CreateIndex
CREATE INDEX "TeamGameChatMessage_roomId_createdAt_id_idx" ON "TeamGameChatMessage"("roomId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "TeamGameChatMessage_expiresAt_idx" ON "TeamGameChatMessage"("expiresAt");

-- AddForeignKey
ALTER TABLE "TeamGameChatRoom" ADD CONSTRAINT "TeamGameChatRoom_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "TeamGame"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameChatMessage" ADD CONSTRAINT "TeamGameChatMessage_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "TeamGameChatRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamGameChatMessage" ADD CONSTRAINT "TeamGameChatMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
