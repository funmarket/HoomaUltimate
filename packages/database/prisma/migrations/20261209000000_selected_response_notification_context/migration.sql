ALTER TYPE "UserNotificationContextType" ADD VALUE 'RIDE_REQUEST_RESPONSE';

-- Existing notices inherit only their original metadata expiry, never a UTC-day approximation.
UPDATE "UserNotification" n SET "expiresAt" = w."expiresAt"
FROM "WhistleMetadata" w
WHERE n."whistleId" = w."id" AND n."expiresAt" IS NULL
  AND n."type" IN ('DIRECT_USER_WHISTLE', 'RIDE_WHISTLE')
  AND n."contextType"::text = w."contextType"::text
  AND n."contextId" = w."contextId" AND n."actorUserId" = w."authorUserId";
