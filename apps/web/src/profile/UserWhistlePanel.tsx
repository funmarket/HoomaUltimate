import type { WhistleDraft } from "@hooma/contracts/whistle";
import { useCallback, useMemo } from "react";
import {
  useWhistleConversation,
  WhistleDisclosure,
  WhistleClose,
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
}: {
  readonly username: string;
  readonly recipientName: string;
  readonly compact?: boolean;
  readonly triggerClassName?: string | undefined;
}) {
  const { me, loading } = useAccount();
  const { authenticationHref } = useHoomaFrontend();

  if (me?.presentation.username === username || (!me && loading)) return null;
  if (!me) {
    const href = authenticationHref(`/profile/${encodeURIComponent(username)}`);
    return href ? (
      <a className={triggerClassName ?? "hooma-outline-control"} href={href}>
        Sign in to Whistle
      </a>
    ) : null;
  }
  return (
    <WhistleDisclosure
      key={JSON.stringify([me.id, username])}
      triggerClassName={
        compact
          ? `whistle-action--card-trigger ${triggerClassName ?? ""}`.trim()
          : "profile-whistle-trigger"
      }
      label={compact ? "Whistle" : "Open Whistle"}
    >
      {({ id, close }) => (
        <DirectWhistle
          username={username}
          recipientName={recipientName}
          compact={compact}
          id={id}
          onClose={close}
        />
      )}
    </WhistleDisclosure>
  );
}

function DirectWhistle({
  username,
  recipientName,
  compact,
  id,
  onClose,
}: {
  username: string;
  recipientName: string;
  compact: boolean;
  id: string;
  onClose: () => void;
}) {
  const { transport } = useHoomaFrontend();
  const profileApi = useMemo(() => createProfileApi(transport), [transport]);
  const list = useCallback(
    (cursor?: string) => profileApi.directWhistles(username, cursor),
    [profileApi, username],
  );
  const send = useCallback(
    (body: WhistleDraft) => profileApi.sendDirectWhistle(username, body),
    [profileApi, username],
  );
  const {
    feed,
    body,
    setBody,
    loading,
    loadingOlder,
    authorized,
    sending,
    error,
    loadOlder,
    submit,
    sendPreset,
    animatedWhistleId,
  } = useWhistleConversation({ list, send, initiallyAuthorized: false });

  return (
    <div
      id={id}
      className={compact ? "profile-whistle profile-whistle--sheet" : "profile-whistle"}
      aria-label={`Direct Whistle with ${recipientName}`}
    >
      <div className="profile-whistle__heading whistle-heading">
        <h3>Whistle {recipientName}</h3>
        <WhistleClose onClose={onClose} />
      </div>
      {authorized || loading ? (
        <WhistleRoom
          items={feed.items}
          animatedWhistleId={animatedWhistleId}
          loading={loading}
          emptyText="No Whistles between you today."
          hasOlder={Boolean(feed.nextCursor)}
          loadingOlder={loadingOlder}
          onLoadOlder={() => void loadOlder()}
        />
      ) : null}

      {authorized ? (
        <WhistleComposer
          label={`Whistle ${recipientName}`}
          placeholder={`Whistle ${recipientName}`}
          value={body}
          onChange={setBody}
          onSubmit={submit}
          sending={sending}
          remaining={feed.remainingToday}
          dailyLimit={feed.dailyLimit}
          onSelectPreset={sendPreset}
          pickerError={error}
          variant="direct"
          compact={compact}
        />
      ) : null}

      {error ? <p role="alert">{error}</p> : null}
    </div>
  );
}
