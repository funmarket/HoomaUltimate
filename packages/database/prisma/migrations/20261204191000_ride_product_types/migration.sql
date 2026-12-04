BEGIN;

CREATE TYPE "RideProductId" AS ENUM (
  'MATCHDAY_RIDE', 'HOOMA_RIDE', 'ON_MY_WAY', 'SPLIT_GAS',
  'REQUEST_RIDE', 'PICK_ME_UP', 'RIDE_SERVICE'
);

-- Commit before any CHECK references the new value of the existing enum.
ALTER TYPE "RideCompensationType" ADD VALUE 'SPLIT_GAS';

COMMIT;
