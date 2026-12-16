-- PostgreSQL's regex engine rejects repetition bounds above 255. Keep the size
-- constraint in length() and restrict the character set with an unbounded regex.
ALTER TABLE "OfficiatingDeviceRecording"
  DROP CONSTRAINT "OfficiatingDeviceRecording_recovery_fields_check";

ALTER TABLE "OfficiatingDeviceRecording"
  ADD CONSTRAINT "OfficiatingDeviceRecording_recovery_fields_check"
  CHECK (("deviceId" IS NULL AND "recoveryPublicKeyDigest" IS NULL AND "recoveryTokenCiphertext" IS NULL) OR
         ("deviceId" IS NOT NULL AND "recoveryPublicKeyDigest" IS NOT NULL AND
          "recoveryPublicKeyDigest" ~ '^[0-9a-f]{64}$' AND "recoveryTokenCiphertext" IS NOT NULL AND
          length("recoveryTokenCiphertext") BETWEEN 300 AND 1200 AND
          "recoveryTokenCiphertext" ~ '^[A-Za-z0-9_-]+$'));
