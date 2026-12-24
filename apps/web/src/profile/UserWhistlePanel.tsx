import { prepareInterfaceOverlay, useHoomaTranslation } from "@hooma/ui/i18n";
import {
  useInboxText,
  whistleComposerCopy,
  whistleRoomCopy,
} from "../notifications/use-inbox-text";
import type { WhistleDraft, HoomaGPreset } from "@hooma/contracts/whistle";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  useWhistleConversation,
  WhistleAction,
  WhistleRoom,
  WhistleComposer,
} from "@hooma/frontend/whistle";
import { createProfileApi } from "@hooma/frontend/profile";
import { useHoomaFrontend } from "@hooma/frontend/shell";
import { useAccount } from "../account/AccountProvider";

export function UserWhistlePanel({
  username,
  recipientName,
  compact = false,
  triggerClassName,
  onClose,
}: {
  readonly username: string;
  readonly recipientName: string;
  readonly compact?: boolean;
  /** Set by a sheet that shows only the conversation; closing it closes the sheet. */
  readonly onClose?: (() => void) | undefined;
  readonly triggerClassName?: string | undefined;
}) {
  const { me, loading } = useAccount();
  const { t: profileText, language } = useHoomaTranslation("profile");
  useEffect(() => {
    if (compact && language === "ar") {
      void prepareInterfaceOverlay("inbox", language).catch(() => undefined);
    }
  }, [compact, language]);
  const { authenticationHref } = useHoomaFrontend();

  if (me?.presentation.username === username || (!me && loading)) return null;
  if (!me) {
    const href = authenticationHref(`/profile/${encodeURIComponent(username)}`);
    return href ? (
      <a className={triggerClassName ?? "hooma-outline-control"} href={href}>
        {compact && language === "ar" ? `${profileText("signIn")} · صفارة` : "Sign in to Whistle"}
      </a>
    ) : null;
  }
  return (
    <DirectWhistle
      key={JSON.stringify([me.id, username])}
      username={username}
      recipientName={recipientName}
      compact={compact}
      triggerClassName={triggerClassName}
      onClose={onClose}
    />
  );
}

function DirectWhistle({
  username,
  recipientName,
  compact,
  triggerClassName,
  onClose,
}: {
  username: string;
  recipientName: string;
  compact: boolean;
  onClose?: (() => void) | undefined;
  triggerClassName?: string | undefined;
}) {
  const { transport } = useHoomaFrontend();
  const { t, language } = useInboxText();
  const arabicCard = compact && language === "ar";
  const recipientLabel = arabicCard
    ? t("playerCardWhistleRecipient", "صفر ل{{name}}", { name: recipientName })
    : `Whistle ${recipientName}`;
  const profileApi = useMemo(() => createProfileApi(transport), [transport]);
  const [open, setOpen] = useState(onClose !== undefined);
  const list = useCallback(
    (cursor?: string) => profileApi.directWhistles(username, cursor),
    [profileApi, username],
  );
  const send = useCallback(
    (body: WhistleDraft) => profileApi.sendDirectWhistle(username, body),
    [profileApi, username],
  );
  const sendHoomaG = useCallback((hoomaG: HoomaGPreset) => send({ hoomaG }), [send]);
  const {
    feed,
    body,
    setBody,
    loading,
    loadingOlder,
    sending,
    error,
    loadOlder,
    submit,
    sendPreset,
    animatedWhistleId,
  } = useWhistleConversation({ list, send, sendHoomaG, enabled: open });

  if (!open && !compact) {
    return (
      <div className="profile-whistle">
        <span className="muted">
          Send a short private signal that disappears at the sender’s daily reset.
        </span>
        <WhistleAction
          className="profile-whistle-trigger"
          type="button"
          label="Open Whistle"
          onClick={() => setOpen(true)}
        />
      </div>
    );
  }

  const conversation = (
    <div
      className={compact ? "profile-whistle profile-whistle--sheet" : "profile-whistle"}
      aria-label={arabicCard ? recipientLabel : `Direct Whistle with ${recipientName}`}
    >
      {compact ? (
        <div className="profile-whistle__heading">
          <h3>{arabicCard ? t("playerCardWhistleTitle", "صفارة حومة") : recipientLabel}</h3>
          <button
            type="button"
            aria-label={arabicCard ? t("close", "Close Whistle") : "Close Whistle"}
            onClick={onClose ?? (() => setOpen(false))}
          >
            ×
          </button>
        </div>
      ) : null}
      <WhistleRoom
        animatedWhistleId={animatedWhistleId}
        items={feed.items}
        loading={loading}
        emptyText={
          arabicCard
            ? t("emptyBoardConversation", "No Whistles between you today.")
            : "No Whistles between you today."
        }
        {...(arabicCard && { text: whistleRoomCopy(t) })}
        hasOlder={Boolean(feed.nextCursor)}
        loadingOlder={loadingOlder}
        onLoadOlder={() => void loadOlder()}
      />

      <WhistleComposer
        onSelectPreset={sendPreset}
        pickerError={error}
        label={recipientLabel}
        placeholder={recipientLabel}
        {...(arabicCard && { text: whistleComposerCopy(t) })}
        value={body}
        onChange={setBody}
        onSubmit={submit}
        sending={sending}
        remaining={feed.remainingToday}
        variant="direct"
        compact={compact}
      />

      {error ? <p role="alert">{error}</p> : null}
    </div>
  );

  if (!compact || onClose) return conversation;
  return (
    <>
      <button
        type="button"
        className={triggerClassName ?? "hooma-outline-control hooma-outline-control--primary"}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {arabicCard ? t("whistle", "صفارة") : "Whistle"}
      </button>
      {open ? conversation : null}
    </>
  );
}
