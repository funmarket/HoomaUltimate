import type { HoomaGPreset, WhistleDraft } from "@hooma/contracts/whistle";
import { useHoomaFrontend } from "@hooma/frontend/shell";
import {
  listBookingWhistles,
  sendBookingWhistle,
  useWhistleConversation,
  WhistleComposer,
  WhistleRoom,
} from "@hooma/frontend/whistle";
import { prepareInterfaceOverlay, useHoomaTranslation } from "@hooma/ui/i18n";
import english from "@hooma/ui/venues-english";
import { useCallback, useEffect, useState } from "react";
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
  const { t: translate } = useHoomaTranslation("venues");
  const text = (key: keyof typeof english & string, options?: Record<string, string>) =>
    translate(key, { defaultValue: english[key] as string, ...options });
  const [refused, setRefused] = useState(0);
  useEffect(() => {
    void prepareInterfaceOverlay("inbox", language).catch(() => undefined);
  }, [language]);
  /** Keeps the refusal's status, so the sheet can say it in the reader's language. */
  const noted = useCallback(async <T,>(request: Promise<T>) => {
    try {
      const result = await request;
      setRefused(0);
      return result;
    } catch (reason) {
      setRefused((reason as { status?: number }).status ?? 0);
      throw reason;
    }
  }, []);
  const list = useCallback(
    (cursor?: string) => noted(listBookingWhistles(transport, bookingId, cursor)),
    [transport, bookingId, noted],
  );
  const send = useCallback(
    (draft: WhistleDraft) => noted(sendBookingWhistle(transport, bookingId, draft)),
    [transport, bookingId, noted],
  );
  const sendHoomaG = useCallback((hoomaG: HoomaGPreset) => send({ hoomaG }), [send]);
  const conversation = useWhistleConversation({ list, send, sendHoomaG, poll: true });
  const label = text("bookingWhistleTitle", { title });
  const failure = conversation.error
    ? text(
        refused === 404
          ? "bookingWhistleMissing"
          : refused === 409
            ? "bookingWhistleClosed"
            : refused === 429
              ? "bookingWhistleLimit"
              : "bookingWhistleFailed",
      )
    : "";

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
          <button type="button" aria-label={text("bookingWhistleClose")} onClick={onClose}>
            ×
          </button>
        </div>
        <WhistleRoom
          animatedWhistleId={conversation.animatedWhistleId}
          items={conversation.feed.items}
          loading={conversation.loading}
          emptyText={text("bookingWhistleEmpty")}
          text={whistleRoomCopy(t)}
          hasOlder={Boolean(conversation.feed.nextCursor)}
          loadingOlder={conversation.loadingOlder}
          onLoadOlder={() => void conversation.loadOlder()}
        />
        <WhistleComposer
          onSelectPreset={conversation.sendPreset}
          pickerError={failure}
          label={label}
          placeholder={label}
          text={whistleComposerCopy(t)}
          value={conversation.body}
          onChange={conversation.setBody}
          onSubmit={conversation.submit}
          sending={conversation.sending}
          remaining={conversation.feed.remainingToday}
          variant="direct"
          compact
        />
        {failure ? <p role="alert">{failure}</p> : null}
      </div>
    </dialog>
  );
}
