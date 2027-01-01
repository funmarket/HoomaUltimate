import type { VenueHostRequest } from "@hooma/contracts/venues";
import { CalendarDays } from "lucide-react";
import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { useVenuesApi } from "./api";
import { listingActivity } from "./venue-catalogue";
import { venueDetailPath } from "./venue-paths";
import { venueError } from "./venue-presentation";
import { useHighlight } from "./use-highlight";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";
import { VenueFeedback } from "./VenueFrame";

function HostRequestCard({
  request,
  highlighted,
  changed,
}: {
  readonly request: VenueHostRequest;
  readonly highlighted: boolean;
  readonly changed: (request: VenueHostRequest) => void;
}) {
  const api = useVenuesApi();
  const { t, catalogue } = useVenuesText();
  const row = useHighlight(highlighted);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const { listing, publisher } = request;

  async function decide(status: "APPROVED" | "REFUSED") {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const result = await api.decideHostRequest(listing.id, {
        revision: listing.revision,
        status,
      });
      changed(result.request);
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <article className="venues-owner-row" ref={row} tabIndex={-1}>
      <span className="venues-owner-icon">
        <CalendarDays size={23} aria-hidden="true" />
      </span>
      <div className="venues-owner-body">
        <h3 dir="auto">
          {listing.published && listing.hostApproval === "APPROVED" ? (
            <Link className="venue-owner-title" to={venueDetailPath(listing.id)}>
              {listing.title}
            </Link>
          ) : (
            listing.title
          )}
        </h3>
        <small>
          {listingActivity(listing, catalogue)}
          {listing.hostApproval ? (
            <span className="venue-owner-status"> {t(listing.hostApproval)}</span>
          ) : null}
        </small>
        <p dir="auto">
          {[
            publisher ? `${publisher.displayName} (@${publisher.username})` : "",
            listing.place?.name,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {listing.description ? <p dir="auto">{listing.description}</p> : null}
        <p dir="auto">{listing.resources.map((resource) => resource.name).join(" · ")}</p>
        <div className="venues-owner-actions">
          {listing.hostApproval !== "APPROVED" ? (
            <button
              className="venues-text-action"
              type="button"
              disabled={pending}
              onClick={() => void decide("APPROVED")}
            >
              {t("approvePlaceRequest")}
            </button>
          ) : null}
          {listing.hostApproval !== "REFUSED" ? (
            <button
              className="venues-text-action"
              type="button"
              disabled={pending}
              onClick={() => void decide("REFUSED")}
            >
              {t(listing.hostApproval === "APPROVED" ? "withdrawApproval" : "refusePlaceRequest")}
            </button>
          ) : null}
        </div>
        <VenueFeedback error={error} />
      </div>
    </article>
  );
}

/** Classes other people want to run at a Place this member owns. */
export function VenueHostRequests({ highlighted }: { readonly highlighted?: string | null }) {
  const api = useVenuesApi();
  const { t } = useVenuesText();
  const read = useCallback(
    async (signal: AbortSignal) => {
      const [page, linked] = await Promise.all([
        api.hostRequests(undefined, signal),
        highlighted ? api.hostRequest(highlighted, signal) : undefined,
      ]);
      const listed = page.requests.filter((item) => item.listing.id !== linked?.listing.id);
      return { requests: linked ? [linked, ...listed] : listed, nextCursor: page.nextCursor };
    },
    [api, highlighted],
  );
  const { value, loading, error, retry } = useVenueRead(read);
  const [extra, setExtra] = useState<Awaited<ReturnType<typeof api.hostRequests>>>();
  const [patches, setPatches] = useState<Record<string, VenueHostRequest>>({});
  const [pending, setPending] = useState(false);
  const [moreError, setMoreError] = useState("");
  const after = extra ? extra.nextCursor : value?.nextCursor;
  const requests = [...(value?.requests ?? []), ...(extra?.requests ?? [])];

  async function more() {
    if (!after || pending) return;
    setPending(true);
    setMoreError("");
    try {
      const result = await api.hostRequests(after);
      setExtra((previous) => ({
        ...result,
        requests: [...(previous?.requests ?? []), ...result.requests],
      }));
    } catch (reason) {
      setMoreError(venueError(reason, t, "readError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <section>
      <VenueFeedback
        loading={loading}
        error={error ? venueError(error, t, "readError") : undefined}
        retry={retry}
      />
      {requests.length ? <h2>{t("placeRequests")}</h2> : null}
      {requests.map((request) => (
        <HostRequestCard
          key={request.listing.id}
          request={patches[request.listing.id] ?? request}
          highlighted={request.listing.id === highlighted}
          changed={(result) =>
            setPatches((current) => ({ ...current, [result.listing.id]: result }))
          }
        />
      ))}
      <VenueFeedback error={moreError} />
      {after ? (
        <button
          type="button"
          className="hooma-touch-action"
          disabled={pending}
          onClick={() => void more()}
        >
          {t(pending ? "loading" : "more")}
        </button>
      ) : null}
    </section>
  );
}
