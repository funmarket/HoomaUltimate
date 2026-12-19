import { hoomaGPresetSchema } from "@hooma/contracts/whistle";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { hoomaGCaption, hoomaGImage } from "./hooma-g";
import { UserAvatar } from "@hooma/ui/media";
import { useHoomaFrontend } from "../context";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { WhistleListItem } from "../api";

type WhistleRoomProps = {
  readonly items: readonly WhistleListItem[];
  readonly animatedWhistleId?: string | undefined;
  readonly loading?: boolean;
  readonly emptyText: string;
  readonly hasOlder?: boolean;
  readonly loadingOlder?: boolean;
  readonly onLoadOlder?: () => void;
  readonly text?: {
    readonly loadingOlder: string;
    readonly loadOlder: string;
    readonly loading: string;
    readonly latest: string;
  };
};

function authorName(whistle: WhistleListItem): string {
  return (
    whistle.author?.presentation?.displayName ||
    whistle.author?.presentation?.username ||
    "HOOMA member"
  );
}

function relativeTime(value: string): string {
  const deltaSeconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (deltaSeconds < 60) return "just now";
  const minutes = Math.floor(deltaSeconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

export function WhistleRoom({
  items,
  loading = false,
  emptyText,
  hasOlder = false,
  loadingOlder = false,
  onLoadOlder,
  text,
  animatedWhistleId,
}: WhistleRoomProps) {
  const { transport } = useHoomaFrontend();
  const { language } = useHoomaTranslation();
  const roomRef = useRef<HTMLDivElement>(null);
  const wasPinnedRef = useRef(true);
  const followingRef = useRef(false);
  const previousLastRef = useRef<WhistleListItem | undefined>(undefined);
  const previousFirstIdRef = useRef<string | null>(null);
  const previousScrollHeightRef = useRef(0);
  const [showLatest, setShowLatest] = useState(false);

  const chronologicalItems = useMemo(
    () =>
      [...items].sort(
        (left, right) =>
          left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id),
      ),
    [items],
  );
  const firstId = chronologicalItems[0]?.id ?? null;
  const last = chronologicalItems.at(-1);
  const lastId = last?.id ?? null;

  function scrollToLatest(behavior: ScrollBehavior = "smooth") {
    const room = roomRef.current;
    if (!room) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const motion = reduced ? "instant" : behavior;
    followingRef.current = motion === "smooth";
    room.scrollTo({ top: room.scrollHeight, behavior: motion });
    wasPinnedRef.current = true;
    setShowLatest(false);
  }

  useLayoutEffect(() => {
    const room = roomRef.current;
    if (!room) return;
    const prependedOlderHistory =
      previousFirstIdRef.current !== null &&
      firstId !== previousFirstIdRef.current &&
      lastId === (previousLastRef.current?.id ?? null);
    if (prependedOlderHistory) {
      room.scrollTop += room.scrollHeight - previousScrollHeightRef.current;
    }
    previousFirstIdRef.current = firstId;
    previousScrollHeightRef.current = room.scrollHeight;
  }, [firstId, lastId, hasOlder]);

  useLayoutEffect(() => {
    if (!last) {
      previousLastRef.current = undefined;
      followingRef.current = false;
      setShowLatest(false);
      return;
    }

    const previous = previousLastRef.current;
    const appended = Boolean(
      previous &&
      (last.createdAt.localeCompare(previous.createdAt) || last.id.localeCompare(previous.id)) > 0,
    );
    if (!previous || (appended && wasPinnedRef.current)) {
      scrollToLatest(previous ? "smooth" : "auto");
    } else if (appended) {
      setShowLatest(true);
    }

    previousLastRef.current = last;
  }, [last]);

  function stopFollowing() {
    if (!followingRef.current) return;
    followingRef.current = false;
    // Cancel the in-flight native animation as soon as the user starts reading elsewhere.
    const room = roomRef.current;
    room?.scrollTo({ top: room.scrollTop, behavior: "instant" });
    onScroll();
  }

  function onScroll() {
    const room = roomRef.current;
    if (!room) return;
    const distanceFromBottom = room.scrollHeight - room.scrollTop - room.clientHeight;
    if (followingRef.current && distanceFromBottom > 2) return;
    followingRef.current = false;
    const pinned = distanceFromBottom <= 48;
    wasPinnedRef.current = pinned;
    setShowLatest(!pinned);
  }

  return (
    <div className="whistle-room-shell">
      <div
        ref={roomRef}
        className="whistle-room"
        onScroll={onScroll}
        onWheel={stopFollowing}
        onPointerDown={stopFollowing}
        onKeyDown={(event) => {
          if (
            ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)
          )
            stopFollowing();
        }}
        tabIndex={0}
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
      >
        {hasOlder && onLoadOlder ? (
          <button
            className="whistle-room__older"
            type="button"
            disabled={loadingOlder}
            onClick={onLoadOlder}
          >
            {loadingOlder
              ? (text?.loadingOlder ?? "Loading older…")
              : (text?.loadOlder ?? "↑ Load older")}
          </button>
        ) : null}
        {loading ? (
          <div className="whistle-room-state">{text?.loading ?? "Listening for Whistles…"}</div>
        ) : null}
        {!loading && !chronologicalItems.length ? (
          <div className="whistle-room-state">{emptyText}</div>
        ) : null}
        {chronologicalItems.map((whistle) => {
          const presentation = whistle.author?.presentation;
          const author = authorName(whistle);
          const preset = hoomaGPresetSchema.safeParse(whistle.hoomaG).data;
          return (
            <article className="whistle-message" key={whistle.id}>
              <div className="whistle-message__avatar" aria-hidden="true">
                <UserAvatar
                  src={resolveCanonicalUserPhotoUrl(presentation?.photoUrl, transport.baseUrl)}
                  displayName={author}
                />
              </div>
              <div className="whistle-message__content">
                <div className="whistle-message__meta">
                  {presentation?.username ? (
                    <a
                      className="whistle-message__author"
                      href={`/profile/${encodeURIComponent(presentation.username)}`}
                    >
                      {author}
                    </a>
                  ) : (
                    <strong>{author}</strong>
                  )}
                  <time dateTime={whistle.createdAt}>{relativeTime(whistle.createdAt)}</time>
                </div>
                <p className="whistle-message__body" dir="auto">
                  {preset ? (
                    <>
                      <img
                        className={
                          whistle.id === animatedWhistleId
                            ? "whistle-hooma-g-ball is-confirmed"
                            : "whistle-hooma-g-ball"
                        }
                        src={hoomaGImage(preset)}
                        alt=""
                        width={preset === "save" ? 44 : 30}
                        height="30"
                        loading="lazy"
                      />{" "}
                      {hoomaGCaption(preset, language)}
                    </>
                  ) : (
                    whistle.body
                  )}
                </p>
              </div>
            </article>
          );
        })}
      </div>
      {showLatest ? (
        <button className="whistle-room__latest" type="button" onClick={() => scrollToLatest()}>
          {text?.latest ?? "↓ Latest"}
        </button>
      ) : null}
    </div>
  );
}
