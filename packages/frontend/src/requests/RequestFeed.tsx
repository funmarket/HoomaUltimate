import type { CommunityTranslator } from "../communities/use-community-text";
import type { HelpRequest } from "@hooma/contracts/requests";
import { RequestIcon } from "../help/HelpIcons";
import { RequestCard } from "./RequestCard";

export function RequestFeed({
  items,
  loading,
  error,
  nextCursor,
  loadingMore,
  filtered = false,
  loadImage,
  onLoadMore,
  translate,
  dateLocale,
}: {
  readonly dateLocale?: string | undefined;
  readonly translate?: CommunityTranslator | undefined;
  readonly items: readonly HelpRequest[];
  readonly loading: boolean;
  readonly error: string;
  readonly nextCursor: string | null;
  readonly loadingMore: boolean;
  readonly filtered?: boolean;
  readonly loadImage?: (requestId: string) => Promise<string>;
  readonly onLoadMore: () => void;
}) {
  if (error) return <p className="status request-error">{error}</p>;
  if (loading)
    return <p className="status">{translate?.("loadingRequests") ?? "Loading Requests…"}</p>;

  if (items.length === 0) {
    return (
      <section className="requests-empty panel">
        <RequestIcon className="requests-empty__icon" />
        <h2>
          {filtered
            ? (translate?.("noFilteredRequests") ?? "No Requests match these filters.")
            : (translate?.("noRequests") ?? "No Requests are listed yet.")}
        </h2>
        <p className="muted">
          {translate?.("createRequestHint") ??
            "Create one if there is something your sports community needs."}
        </p>
      </section>
    );
  }

  return (
    <>
      <section className="request-list" aria-label="Requests">
        {items.map((item) => (
          <RequestCard
            key={item.id}
            item={item}
            loadImage={loadImage}
            translate={translate}
            dateLocale={dateLocale}
          />
        ))}
      </section>
      {nextCursor ? (
        <button
          type="button"
          className="help-action hooma-outline-control hooma-action"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {loadingMore
            ? (translate?.("loading") ?? "Loading…")
            : (translate?.("loadMore") ?? "Load more")}
        </button>
      ) : null}
    </>
  );
}
