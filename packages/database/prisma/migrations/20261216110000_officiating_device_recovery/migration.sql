-- Idempotent preparation recovery is scoped to one fixture/device identity. The reusable
-- credential remains encrypted to a non-exportable client private key; only its digest
-- and RSA-OAEP ciphertext are stored on the server.
ALTER TABLE "OfficiatingDeviceRecording"
  ADD COLUMN "deviceId" TEXT,
  ADD COLUMN "recoveryPublicKeyDigest" TEXT,
  ADD COLUMN "recoveryTokenCiphertext" TEXT;

CREATE UNIQUE INDEX "OfficiatingDeviceRecording_officiatingMatchId_deviceId_key"
  ON "OfficiatingDeviceRecording"("officiatingMatchId", "deviceId");

ALTER TABLE "OfficiatingDeviceRecording"
  ADD CONSTRAINT "OfficiatingDeviceRecording_recovery_fields_check"
  CHECK (("deviceId" IS NULL AND "recoveryPublicKeyDigest" IS NULL AND "recoveryTokenCiphertext" IS NULL) OR
         ("deviceId" IS NOT NULL AND "recoveryPublicKeyDigest" IS NOT NULL AND
          "recoveryPublicKeyDigest" ~ '^[0-9a-f]{64}$' AND "recoveryTokenCiphertext" IS NOT NULL AND
          "recoveryTokenCiphertext" ~ '^[A-Za-z0-9_-]{300,1200}$'));
