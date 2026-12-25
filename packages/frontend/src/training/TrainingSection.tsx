import { useCallback, useState } from "react";
import { MyTraining } from "./MyTraining";
import { ReadyTrainings } from "./ReadyTrainings";
import "./training-list.css";

/** All of training in one place: start one, your own trainings, and what you did. */
export function TrainingSection({
  userId,
  offlineOwnerId = null,
  signInHref,
  accountError,
}: {
  readonly userId: string | null;
  /** Who may train here while HOOMA cannot be reached. */
  readonly offlineOwnerId?: string | null;
  readonly signInHref: string | null;
  readonly accountError: string;
}) {
  const [changes, setChanges] = useState(0);
  const refresh = useCallback(() => setChanges((value) => value + 1), []);
  const owner = userId ?? offlineOwnerId;
  return (
    <div className="training-page">
      {accountError && !owner ? (
        <p role="alert">Unable to load your HOOMA account.</p>
      ) : (
        <ReadyTrainings userId={owner} signInHref={signInHref} onSaved={refresh} />
      )}
      {userId ? (
        <MyTraining key={userId} userId={userId} changes={changes} />
      ) : owner ? (
        <p className="training-notice" role="status">
          No signal. You can still train; your trainings and history come back with it.
        </p>
      ) : null}
    </div>
  );
}
