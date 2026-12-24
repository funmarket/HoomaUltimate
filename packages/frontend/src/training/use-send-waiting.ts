import { useCallback } from "react";
import { useIdentityScope } from "../identity-scope";
import type { TrainingApi } from "./training-api";
import { sendWaiting } from "./training-store";

/**
 * Sends what this athlete's phone still holds, but only while HOOMA confirms that they are the one
 * signed in. Until then everything stays on the phone, so it can never land in another account.
 */
export function useSendWaiting(userId: string, api: TrainingApi): () => Promise<string | null> {
  const account = useIdentityScope();
  const confirmed = account === undefined || account === userId;
  return useCallback(
    () => (confirmed ? sendWaiting(userId, api) : Promise.resolve(null)),
    [confirmed, userId, api],
  );
}
