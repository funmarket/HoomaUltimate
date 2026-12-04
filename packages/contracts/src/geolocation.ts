import { z } from "zod";

export const locationSearchInputSchema = z
  .object({ query: z.string().trim().min(1).max(200) })
  .strict();

export type GeocodedLocation = {
  readonly label: string;
  readonly latitude: number;
  readonly longitude: number;
};
