import type { WhistleDraft, HoomaGPreset } from "@hooma/contracts/whistle";
import {
  useInboxText,
  whistleRoomCopy,
  whistleComposerCopy,
} from "../notifications/use-inbox-text";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { WhistleBoardCategory, WhistleBoardPage } from "@hooma/contracts/whistle";
import { useWhistleConversation, WhistleComposer, WhistleRoom } from "@hooma/frontend/whistle";
import { useHoomaFrontend } from "@hooma/frontend/shell";
import { ActivityTime } from "../activity/ActivityTime";
import { useAccount } from "../account/AccountProvider";

const categories = {
  drive: "Drive",
  play: "Play",
  watch: "Watch",
  community: "Communities",
  athletes: "Athletes",
  direct: "Direct",
  gamer: "Gamers",
} satisfies Record<WhistleBoardCategory, string>;

type Row = WhistleBoardPage["items"][number];

function BoardConversation({ row, onClose }: { readonly row: Row; readonly onClose: () => void }) {
  const { t } = useInboxText();
  const { api } = useHoomaFrontend();
  const list = useCallback(
    (cursor?: string) => api.whistles.boardConversation(row.activityId, cursor),
    [api, row.activityId],
  );
  const send = useCallback(
    (body: WhistleDraft) => api.whistles.sendBoardWhistle(row.activityId, body),
    [api, row.activityId],
  );
  const sendHoomaG = useCallback((hoomaG: HoomaGPreset) => send({ hoomaG }), [send]);
  const controller = useWhistleConversation({
    list,
    send,
    sendHoomaG,
    canCompose: row.canReply,
    initiallyAuthorized: false,
    poll: true,
  });

  useEffect(() => {
    const timer = window.setTimeout(onClose, Math.max(0, Date.parse(row.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [onClose, row.expiresAt]);

  return (
    <section className="panel hooma-whistle-board-conversation" aria-label={row.label}>
      <header>
        <h2>{row.label}</h2>
        <button className="hooma-notification-refresh" type="button" onClick={onClose}>
          {t("close", "Close conversation")}
        </button>
      </header>
      {controller.error ? <p role="alert">{controller.error}</p> : null}
      <WhistleRoom
        animatedWhistleId={controller.animatedWhistleId}
        text={whistleRoomCopy(t)}
        items={controller.feed.items}
        loading={controller.loading}
        emptyText={t("emptyBoardConversation", "No Whistles available.")}
        hasOlder={Boolean(controller.feed.nextCursor)}
        loadingOlder={controller.loadingOlder}
        onLoadOlder={() => void controller.loadOlder()}
      />
      {row.canReply && controller.authorized ? (
        <WhistleComposer
          onSelectPreset={controller.sendPreset}
          pickerError={controller.error}
          text={whistleComposerCopy(t)}
          label={t("replyLabel", "Reply to this conversation")}
          placeholder={t("writeReply", "Write your reply")}
          value={controller.body}
          onChange={controller.setBody}
          onSubmit={controller.submit}
          remaining={controller.feed.remainingToday}
          sending={controller.sending}
          variant="direct"
        />
      ) : null}
    </section>
  );
}

function MyWhistleBoard() {
  const { t } = useInboxText();
  const { api } = useHoomaFrontend();
  const [category, setCategory] = useState<WhistleBoardCategory>();
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState<WhistleBoardPage>({ items: [], nextCursor: null });
  const [selected, setSelected] = useState<Row | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);

  const close = useCallback(() => setSelected(null), []);
  const load = useCallback(
    async (cursor?: string) => {
      if (pending.current) return;
      const request = new AbortController();
      pending.current = request;
      setLoading(true);
      setError(false);
      try {
        const next = await api.whistles.board({ category, search, cursor }, request.signal);
        if (request.signal.aborted) return;
        setPage((previous) => {
          const ids = new Set(previous.items.map((row) => row.activityId));
          return cursor
            ? {
                items: [...previous.items, ...next.items.filter((row) => !ids.has(row.activityId))],
                nextCursor: next.nextCursor,
              }
            : next;
        });
      } catch {
        if (!request.signal.aborted) setError(true);
      } finally {
        if (pending.current === request) {
          pending.current = null;
          setLoading(false);
        }
      }
    },
    [api, category, search],
  );

  useEffect(() => {
    setPage({ items: [], nextCursor: null });
    setSelected(null);
    void load();
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [load]);

  const activeItems = page.items.filter((row) => Date.parse(row.expiresAt) > Date.now());
  useEffect(() => {
    const expiries = page.items
      .map((row) => Date.parse(row.expiresAt))
      .filter((expiry) => expiry > Date.now());
    if (!expiries.length) return;
    const timer = setTimeout(
      () => {
        setPage((current) => ({
          items: current.items.filter((row) => Date.parse(row.expiresAt) > Date.now()),
          nextCursor: null,
        }));
        void load();
      },
      Math.max(0, Math.min(...expiries) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [page.items, load]);

  function searchBoard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(draftSearch.trim());
  }

  return (
    <div className="hooma-lane--content hooma-my-whistle-board">
      <h1>{t("board", "My Whistle Board")}</h1>
      <p>{t("boardIntro", "Your available conversations from today.")}</p>
      <form role="search" onSubmit={searchBoard}>
        <label>
          {t("searchConversations", "Search conversations")}
          <input
            maxLength={100}
            value={draftSearch}
            onChange={(event) => setDraftSearch(event.target.value)}
          />
        </label>
        <button className="hooma-notification-refresh" type="submit">
          {t("search", "Search")}
        </button>
      </form>
      <div
        className="hooma-notification-filters"
        role="group"
        aria-label={t("conversationFilters", "Conversation filters")}
      >
        <button
          className="hooma-notification-refresh"
          type="button"
          aria-pressed={!category}
          onClick={() => setCategory(undefined)}
        >
          {t("all", "All")}
        </button>
        {(Object.keys(categories) as WhistleBoardCategory[]).map((kind) => (
          <button
            key={kind}
            className="hooma-notification-refresh"
            type="button"
            aria-pressed={category === kind}
            onClick={() => setCategory(kind)}
          >
            {t(kind, categories[kind])}
          </button>
        ))}
      </div>
      {selected ? (
        <BoardConversation key={selected.activityId} row={selected} onClose={close} />
      ) : null}
      {error ? (
        <p role="alert">
          {t("boardError", "Conversations could not be loaded.")}{" "}
          <button type="button" onClick={() => void load()}>
            {t("retry", "Retry")}
          </button>
        </p>
      ) : null}
      {loading ? <p role="status">{t("boardLoading", "Loading conversations…")}</p> : null}
      {!loading && !error && !activeItems.length && !page.nextCursor ? (
        <p>{t("boardEmpty", "No available conversations.")}</p>
      ) : null}
      <ul>
        {activeItems.map((row) => (
          <li key={row.activityId}>
            <button
              className="hooma-notification-item"
              type="button"
              onClick={() => setSelected(row)}
            >
              <strong>{row.label}</strong>
              <span>{t(row.category, categories[row.category])}</span>
              <ActivityTime dateTime={row.latestAt} />
              {row.unreadNotices ? (
                <span>
                  {row.unreadNotices === 1
                    ? t("boardNotice", "{{count}} unread notice", { count: row.unreadNotices })
                    : t("boardNotices", "{{count}} unread notices", { count: row.unreadNotices })}
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
      {page.nextCursor ? (
        <button
          className="hooma-notification-refresh"
          type="button"
          disabled={loading}
          onClick={() => void load(page.nextCursor ?? undefined)}
        >
          {t("loadMore", "Load more")}
        </button>
      ) : null}
    </div>
  );
}

export function MyWhistleBoardPage() {
  const { t } = useInboxText();
  const { me, loading } = useAccount();
  if (loading || !me) {
    return (
      <div className="hooma-lane--content">
        {loading ? (
          <p role="status">{t("loadingBoard", "Loading My Whistle Board…")}</p>
        ) : (
          <p>{t("signInBoard", "Sign in to open My Whistle Board.")}</p>
        )}
      </div>
    );
  }
  return <MyWhistleBoard key={me.id} />;
}
