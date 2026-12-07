ALTER TABLE "AthletesCalendarEntry"
  ADD COLUMN "meetingLatitude" DOUBLE PRECISION,
  ADD COLUMN "meetingLongitude" DOUBLE PRECISION,
  ADD COLUMN "meetingLabel" TEXT,
  ADD CONSTRAINT "AthletesCalendarEntry_meeting_point_check" CHECK (
    num_nonnulls("meetingLatitude", "meetingLongitude", "meetingLabel") = 0
    OR (
      num_nonnulls("meetingLatitude", "meetingLongitude", "meetingLabel") = 3
      AND "meetingLatitude" BETWEEN -90 AND 90
      AND "meetingLongitude" BETWEEN -180 AND 180
      AND char_length("meetingLabel") BETWEEN 1 AND 240
      AND "meetingLabel" ~ '[^[:space:]]'
    )
  );
