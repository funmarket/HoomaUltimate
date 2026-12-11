import { z } from "zod";

export const TEAM_IDENTITY_MEDIA_RECONCILE_TOPIC = "team.identity-media.reconcile-object";
export const teamIdentityMediaCleanupPayloadSchema = z.object({
  teamId: z.string().min(1),
  mediaId: z.string().min(1),
  slot: z.enum(["badge", "banner"]),
  objectKey: z.string().min(1),
});
export type TeamIdentityMediaCleanupPayload = z.infer<typeof teamIdentityMediaCleanupPayloadSchema>;

export const TEAM_POSITION_ROLES = [
  "GK",
  "CB",
  "FB",
  "WB",
  "DM",
  "CM",
  "AM",
  "W",
  "ST",
  "ANY",
] as const;

export const teamFormationSchema = z
  .string()
  .trim()
  .min(3)
  .max(20)
  .regex(
    /^\d+(?:-\d+){1,4}$/,
    "Formation must use numbers separated by hyphens, for example 4-3-3 or 4-2-3-1",
  );

export const teamLineupSlotSchema = z.object({
  teamPlayerId: z.string().min(1).optional().nullable(),
  position: z.enum(TEAM_POSITION_ROLES),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  isStarter: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(50).default(0),
});
