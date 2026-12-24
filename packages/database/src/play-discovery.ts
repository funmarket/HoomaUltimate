import { Prisma } from "@prisma/client";

export const occupiedPlayRsvpStatuses = ["CONFIRMED", "ATTENDED"] as const;

/** All three Play discovery reads use the occupied roster before applying their result caps. */
export const openPlayCapacitySql = Prisma.sql`
  (e."capacity" IS NULL OR (
    SELECT COUNT(*) FROM "EventRsvp" r
    WHERE r."eventId" = e.id AND r.status IN (${Prisma.join(
      occupiedPlayRsvpStatuses.map((status) => Prisma.sql`CAST(${status} AS "EventRsvpStatus")`),
    )})
  ) < e."capacity")
`;
