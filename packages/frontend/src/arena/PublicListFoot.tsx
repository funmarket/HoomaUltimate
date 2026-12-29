import type { usePublicList } from "./use-public-list";
import "./arena-parts.css";

/** What stands under a public list: still loading, failed, more to show, or nothing at all. */
export function PublicListFoot({
  list,
  what,
  messages,
  empty,
}: {
  readonly list: ReturnType<typeof usePublicList<unknown>>;
  /** Said when nothing is shown, or null when something is. */
  readonly empty: string | null;
} & (
  | { readonly what: string; readonly messages?: never }
  | {
      readonly what?: never;
      readonly messages: {
        readonly failed: string;
        readonly loading: string;
        readonly more: string;
        readonly retry?: string;
      };
    }
)) {
  if (list.failed)
    return (
      <div className="arena-canvas arena-note" role="alert">
        <p>{messages?.failed ?? `Unable to load ${what}.`}</p>
        <button type="button" className="arena-link" onClick={list.retry}>
          {messages?.retry ?? "Try again"}
        </button>
      </div>
    );
  if (list.items === null)
    return (
      <p className="arena-canvas arena-note" role="status">
        {messages?.loading ?? `Loading ${what}…`}
      </p>
    );
  if (list.more)
    return (
      <div className="arena-canvas arena-note">
        <button
          type="button"
          className="arena-link"
          disabled={list.loadingMore}
          onClick={list.more}
        >
          {list.loadingMore
            ? (messages?.loading ?? "Loading…")
            : (messages?.more ?? `Show more ${what}`)}
        </button>
      </div>
    );
  return empty ? <p className="arena-canvas arena-note">{empty}</p> : null;
}
