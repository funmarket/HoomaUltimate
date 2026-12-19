-- Keep the current total for older writers and preserve all in-window sends as unclassified.
ALTER TABLE "WhistleQuota"
  ADD COLUMN "groupUsed" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "privateUsed" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "scopeResetsAt" TIMESTAMP(3);
