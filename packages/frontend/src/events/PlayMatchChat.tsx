import { useHoomaTranslation } from "@hooma/ui";
import { UserAvatar } from "@hooma/ui/media";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import type { EventChatRecord } from "./api";
import { playFailure } from "./play-copy";
import { useEventApi } from "./useEventApi";

export const MATCH_CHAT_ANCHOR = "match-chat";

/** The temporary match chat under the lineup. The server decides who may read it and when it is open. */
export function PlayMatchChat({ eventId }: { readonly eventId: string }) {
  const { t } = useHoomaTranslation("play");
  const eventApi = useEventApi();
  const { protectedError, transport } = useHoomaFrontend();
  const section = useRef<HTMLElement>(null);
  const [messages, setMessages] = useState<EventChatRecord[] | null>(null);
  const [closed, setClosed] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const reload = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      try {
        const next = await eventApi.chat(eventId);
        if (!isCurrent()) return;
        setMessages(next);
        setClosed(false);
      } catch (reason) {
        if (!isCurrent()) return;
        // Anyone may browse the lineup; a refused read closes the chat instead of leaving the page.
        if (reason instanceof HoomaApiError && [401, 403].includes(reason.status)) setClosed(true);
        else setError(playFailure(reason, "chatLoadError", protectedError));
      }
    },
    [eventApi, eventId, protectedError],
  );

  useEffect(() => {
    let current = true;
    setMessages(null);
    setClosed(false);
    setError("");
    void reload(() => current);
    return () => {
      current = false;
    };
  }, [reload]);

  useEffect(() => {
    // Links to the former chat page land here once the lineup above has its height.
    if (window.location.hash === `#${MATCH_CHAT_ANCHOR}`) section.current?.scrollIntoView();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const form = event.currentTarget;
    setSending(true);
    setError("");
    try {
      await eventApi.postChat(eventId, String(new FormData(form).get("body")));
      form.reset();
      await reload();
    } catch (reason) {
      setError(playFailure(reason, "chatSendError", protectedError));
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      ref={section}
      id={MATCH_CHAT_ANCHOR}
      className="play-panel play-chat"
      aria-labelledby="play-chat-title"
    >
      <h2 id="play-chat-title">{t("matchChat")}</h2>
      {messages?.length && !closed ? (
        <ol className="play-chat__messages">
          {messages.map((message) => {
            const person = message.user?.presentation;
            const name = person?.displayName ?? t("hoomaPlayer");
            return (
              <li key={message.id} data-mine={message.isMine || undefined}>
                <span className="play-chat__portrait" aria-hidden="true">
                  <UserAvatar
                    src={resolveCanonicalUserPhotoUrl(person?.photoUrl ?? null, transport.baseUrl)}
                    displayName={name}
                  />
                </span>
                <div>
                  <strong>
                    <bdi>{name}</bdi>
                  </strong>
                  <p dir="auto">{message.body}</p>
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
      {messages && !closed ? (
        <form className="play-chat__compose" onSubmit={(event) => void submit(event)}>
          <input
            name="body"
            maxLength={1200}
            placeholder={t("messagePlayers")}
            aria-label={t("messagePlayers")}
            autoComplete="off"
            required
          />
          <button type="submit" disabled={sending}>
            {t("send")}
          </button>
        </form>
      ) : null}
      <p className="play-chat__help">{t("temporaryChatHelp")}</p>
      {error ? <p className="error">{error}</p> : null}
    </section>
  );
}
