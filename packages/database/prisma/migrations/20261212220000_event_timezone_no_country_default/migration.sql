-- An Event's time zone is chosen by the client (venue or device); the database must not assume a country.
-- Only the column default is removed: existing rows keep their stored value and nothing is rewritten.
ALTER TABLE "Event" ALTER COLUMN "timezone" DROP DEFAULT;
