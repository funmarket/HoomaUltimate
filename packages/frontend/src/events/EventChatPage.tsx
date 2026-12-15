import { PlayCatalogPending } from "./PlayCatalogPending";
import { playFailure } from "./play-copy";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useState, type FormEvent } from "react";
import { useHoomaFrontend } from "../context";
import type { EventChatRecord } from "./api";
import { useEventApi } from "./useEventApi";
export function EventChatPage({ eventId }: { readonly eventId: string }) {
  const { t, ready } = useHoomaTranslation("play");
  const eventApi = useEventApi();
  const { protectedError } = useHoomaFrontend();
  const [messages, setMessages] = useState<EventChatRecord[]>([]);
  const [error, setError] = useState("");
  const reload = () =>
    eventApi
      .chat(eventId)
      .then(setMessages)
      .catch((reason) => setError(playFailure(reason, "chatLoadError", protectedError)));
  useEffect(() => {
    void reload();
  }, [eventApi, eventId]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError("");
    void eventApi
      .postChat(eventId, String(data.get("body")))
      .then(() => {
        form.reset();
        return reload();
      })
      .catch((reason) => setError(playFailure(reason, "chatSendError", protectedError)));
  }
  if (!ready) return <PlayCatalogPending />;

  return (
    <div className="hooma-lane--content">
      <section>
        <p className="eyebrow">{t("eventChat")}</p>
        <h2>{t("matchChat")}</h2>
        <p className="muted">{t("temporaryChatHelp")}</p>
        {error ? <p className="error">{error}</p> : null}
        <div className="chat-list">
          {messages.map((message) => (
            <article key={message.id}>
              <strong>{message.user?.presentation?.displayName ?? "Player"}</strong>
              <p>{message.body}</p>
            </article>
          ))}
        </div>
        <form className="chat-compose" onSubmit={submit}>
          <input name="body" maxLength={1200} placeholder={t("messagePlayers")} required />
          <button type="submit">{t("send")}</button>
        </form>
      </section>
    </div>
  );
}
