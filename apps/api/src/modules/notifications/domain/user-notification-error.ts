export type UserNotificationErrorCode =
  "USER_NOTIFICATION_NOT_FOUND" | "USER_NOTIFICATION_INVALID_CURSOR";

export class UserNotificationError extends Error {
  constructor(
    readonly code: UserNotificationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "UserNotificationError";
  }
}
