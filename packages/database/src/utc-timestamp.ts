import { Prisma } from "@prisma/client";

/** Explicit UTC representation for raw SQL against Prisma TIMESTAMP WITHOUT TIME ZONE columns. */
export function utcTimestamp(value: Date): Prisma.Sql {
  return Prisma.sql`(${value.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;
}
