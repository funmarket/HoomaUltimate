import type { usePublicList } from "./use-public-list";
import "./arena-parts.css";

/** What stands under a public list: still loading, failed, more to show, or nothing at all. */
export function PublicListFoot({
  list,
  what,
  empty,
}: {
  readonly list: ReturnType<typeof usePublicList<unknown>>;
  /** "athletes" or "challenges", inside a sentence. */
  readonly what: string;
  /** Said when nothing is shown, or null when something is. */
  readonly empty: string | null;
}) {
  if (list.failed)
    return (
      <div className="arena-canvas arena-note" role="alert">
        <p>Unable to load {what}.</p>
        <button type="button" className="arena-link" onClick={list.retry}>
          Try again
        </button>
      </div>
    );
  if (list.items === null)
    return (
      <p className="arena-canvas arena-note" role="status">
        Loading {what}…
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
          {list.loadingMore ? "Loading…" : `Show more ${what}`}
        </button>
      </div>
    );
  return empty ? <p className="arena-canvas arena-note">{empty}</p> : null;
}
