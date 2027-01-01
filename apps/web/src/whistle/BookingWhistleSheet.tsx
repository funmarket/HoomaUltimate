import type { HoomaGPreset, WhistleDraft } from "@hooma/contracts/whistle";
import { useHoomaFrontend } from "@hooma/frontend/shell";
import {
  listBookingWhistles,
  sendBookingWhistle,
  useWhistleConversation,
  WhistleComposer,
  WhistleRoom,
} from "@hooma/frontend/whistle";
import { prepareInterfaceOverlay } from "@hooma/ui/i18n";
import { useCallback, useEffect } from "react";
import {
  useInboxText,
  whistleComposerCopy,
  whistleRoomCopy,
} from "../notifications/use-inbox-text";
import { useModalDialog } from "../profile/use-modal-dialog";
import "../profile/user-whistle-sheet.css";

/** The Whistle of one venue booking, shared by the booker and whoever manages the venue. */
export function BookingWhistleSheet({
  bookingId,
  title,
  onClose,
}: {
  readonly bookingId: string;
  readonly title: string;
  readonly onClose: () => void;
}) {
  const dialogRef = useModalDialog(onClose);
  const { transport } = useHoomaFrontend();
  const { t, language } = useInboxText();
  const arabic = language === "ar";
  useEffect(() => {
    if (arabic) void prepareInterfaceOverlay("inbox", language).catch(() => undefined);
  }, [arabic, language]);
  const list = useCallback(
    (cursor?: string) => listBookingWhistles(transport, bookingId, cursor),
    [transport, bookingId],
  );
  const send = useCallback(
    (draft: WhistleDraft) => sendBookingWhistle(transport, bookingId, draft),
    [transport, bookingId],
  );
  const sendHoomaG = useCallback((hoomaG: HoomaGPreset) => send({ hoomaG }), [send]);
  const conversation = useWhistleConversation({ list, send, sendHoomaG, poll: true });
  const label = `Whistle ${title}`;

  return (
    <dialog
      ref={dialogRef}
      className="user-whistle-sheet"
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="profile-whistle profile-whistle--sheet">
        <div className="profile-whistle__heading">
          <h3>{label}</h3>
          <button type="button" aria-label="Close Whistle" onClick={onClose}>
            ×
          </button>
        </div>
        <WhistleRoom
          animatedWhistleId={conversation.animatedWhistleId}
          items={conversation.feed.items}
          loading={conversation.loading}
          emptyText="No Whistles about this booking today."
          {...(arabic && { text: whistleRoomCopy(t) })}
          hasOlder={Boolean(conversation.feed.nextCursor)}
          loadingOlder={conversation.loadingOlder}
          onLoadOlder={() => void conversation.loadOlder()}
        />
        <WhistleComposer
          onSelectPreset={conversation.sendPreset}
          pickerError={conversation.error}
          label={label}
          placeholder={label}
          {...(arabic && { text: whistleComposerCopy(t) })}
          value={conversation.body}
          onChange={conversation.setBody}
          onSubmit={conversation.submit}
          sending={conversation.sending}
          remaining={conversation.feed.remainingToday}
          variant="direct"
          compact
        />
        {conversation.error ? <p role="alert">{conversation.error}</p> : null}
      </div>
    </dialog>
  );
}
