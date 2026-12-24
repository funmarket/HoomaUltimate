import { z } from "zod";

export const teamJoinRequestStatusSchema = z.enum(["PENDING", "ACCEPTED", "DECLINED", "CANCELLED"]);
export type TeamJoinRequestStatus = z.infer<typeof teamJoinRequestStatusSchema>;

export const teamJoinRequestInputSchema = z
  .object({ message: z.string().trim().max(280).optional() })
  .strict();
export type TeamJoinRequestInput = z.infer<typeof teamJoinRequestInputSchema>;
