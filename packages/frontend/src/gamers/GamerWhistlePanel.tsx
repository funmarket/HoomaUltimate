import { useCallback } from "react";
import { useHoomaFrontend } from "../context";
import { WhistleComposer } from "../whistle/WhistleComposer";
import { WhistleRoom } from "../whistle/WhistleRoom";
import { useWhistleConversation } from "../whistle/useWhistleConversation";
import { listGamerWhistles, sendGamerWhistle } from "./gamer-whistle-api";

export function GamerWhistlePanel({
  otherProfileId,
  recipientName,
  onClose,
}: {
  readonly otherProfileId: string;
  readonly recipientName: string;
  readonly onClose: () => void;
}) {
  const { transport } = useHoomaFrontend();
  const list = useCallback(
    (cursor?: string) => listGamerWhistles(transport, otherProfileId, cursor),
    [transport, otherProfileId],
  );
  const send = useCallback(
    (body: string) => sendGamerWhistle(transport, otherProfileId, body),
    [transport, otherProfileId],
  );
  const { feed, body, setBody, loading, loadingOlder, sending, error, loadOlder, submit } =
    useWhistleConversation({ list, send });

  return (
    <section className="gamer-whistle-panel" aria-label={`Whistle ${recipientName}`}>
      <div className="gamer-whistle-panel-heading">
        <div>
          <span>DIRECT WHISTLE</span>
          <strong>{recipientName}</strong>
        </div>
        <button type="button" onClick={onClose} aria-label="Close Whistle composer">
          ×
        </button>
      </div>

      <WhistleRoom
        items={feed.items}
        loading={loading}
        emptyText="No Whistles between you today."
        hasOlder={Boolean(feed.nextCursor)}
        loadingOlder={loadingOlder}
        onLoadOlder={() => void loadOlder()}
      />

      <WhistleComposer
        label={`Whistle ${recipientName}`}
        placeholder={`Whistle ${recipientName}`}
        value={body}
        onChange={setBody}
        onSubmit={submit}
        sending={sending}
        remaining={feed.remainingToday}
        variant="gamer"
      />

      {error ? <div className="gamer-whistle-error">{error}</div> : null}
    </section>
  );
}
