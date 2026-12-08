import { z } from "zod";

export const notificationListQuerySchema = z.object({
  category: z.enum(["whistle", "bookings", "moderation", "security"]).optional(),
  unread: z.enum(["true", "false"]).optional(),
  cursor: z.string().min(1).max(512).optional(),
});

export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;
