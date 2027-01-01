import {
  venueListingInputSchema,
  VENUE_SALE_UNITS,
  type VenueListing,
} from "@hooma/contracts/venues";
import { CalendarDays, Ticket, Dumbbell } from "lucide-react";
import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { useVenuesApi } from "./api";
import { listingActivity } from "./venue-catalogue";
import { venueDetailPath, venueEditPath } from "./venue-paths";
import { venueError, venueMoney } from "./venue-presentation";
import { useVenueRead } from "./use-venue-read";
import { useHighlight } from "./use-highlight";
import { useVenuesText } from "./use-venues-text";
import { VenueFeedback } from "./VenueFrame";

function OwnerListingCard({
  listing,
  highlighted,
  changed,
}: {
  readonly listing: VenueListing;
  readonly highlighted: boolean;
  readonly changed: (listing: VenueListing) => void;
}) {
  const api = useVenuesApi();
  const { t, catalogue, language } = useVenuesText();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const row = useHighlight(highlighted);

  async function toggle() {
    if (pending) return;
    const { id, revision } = listing;
    setPending(true);
    setError("");
    try {
      const next = venueListingInputSchema
        .strip()
        .parse({ ...listing, published: !listing.published });
      const result = await api.update(id, { revision, listing: next });
      changed(result.listing);
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <article className="venues-owner-row" ref={row} tabIndex={-1}>
      <span className="venues-owner-icon">
        {listing.kind === "GYM" ? (
          <Dumbbell size={23} aria-hidden="true" />
        ) : listing.kind === "CLASS" ? (
          <CalendarDays size={23} aria-hidden="true" />
        ) : (
          <Ticket size={23} aria-hidden="true" />
        )}
      </span>
      <div className="venues-owner-body">
        <h3 dir="auto">
          {listing.published ? (
            <Link className="venue-owner-title" to={venueDetailPath(listing.id)}>
              {listing.title}
            </Link>
          ) : (
            listing.title
          )}
        </h3>
        <small>
          {listingActivity(listing, catalogue)}{" "}
          <span className="venue-owner-status">
            {t(listing.published ? "published" : "unlisted")}
          </span>
          {listing.hostApproval === "PENDING" || listing.hostApproval === "REFUSED" ? (
            <span className="venue-owner-status">
              {" "}
              {t(listing.hostApproval === "PENDING" ? "awaitingPlace" : "placeRefused")}
            </span>
          ) : null}
        </small>
        <p dir="auto">
          {[
            listing.place?.name ?? t("independent"),
            listing.place?.city ?? listing.standaloneLocation?.city,
            listing.place?.address,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {listing.options[0] ? (
          <strong className="venues-owner-price">
            {venueMoney(listing.options[0].priceMinor, listing.currency, language)} ·{" "}
            {catalogue(
              VENUE_SALE_UNITS[listing.options[0].catalogueUnit as keyof typeof VENUE_SALE_UNITS]
                ?.label ?? listing.options[0].name,
            )}
          </strong>
        ) : null}
        <div className="venues-owner-actions">
          <Link to={venueEditPath(listing.id)} className="venues-text-action">
            {t("edit")} ›
          </Link>
          <button
            className="venues-text-action"
            type="button"
            disabled={pending}
            onClick={() => void toggle()}
          >
            {t(listing.published ? "unlist" : "publish")}
          </button>
        </div>
        <VenueFeedback error={error} />
      </div>
    </article>
  );
}

export function VenueOwnerListings({ highlighted }: { readonly highlighted?: string | null }) {
  const api = useVenuesApi();
  const { t } = useVenuesText();
  const read = useCallback((signal: AbortSignal) => api.mine(undefined, signal), [api]);
  const { value, loading, error, retry } = useVenueRead(read);
  const [extra, setExtra] = useState<Awaited<ReturnType<typeof api.mine>>>();
  const [patches, setPatches] = useState<Record<string, VenueListing>>({});
  const [pending, setPending] = useState(false);
  const [moreError, setMoreError] = useState("");
  const nextCursor = extra ? extra.nextCursor : value?.nextCursor;
  const listings = [...(value?.listings ?? []), ...(extra?.listings ?? [])];

  async function more() {
    if (!nextCursor || pending) return;
    setPending(true);
    setMoreError("");
    try {
      const result = await api.mine(nextCursor);
      setExtra((previous) => ({
        ...result,
        listings: [...(previous?.listings ?? []), ...result.listings],
      }));
    } catch (reason) {
      setMoreError(venueError(reason, t, "readError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <VenueFeedback
        loading={loading}
        error={error ? venueError(error, t, "readError") : undefined}
        retry={retry}
      />
      {value && !listings.length ? <p>{t("noListings")}</p> : null}
      {listings.map((listing) => (
        <OwnerListingCard
          key={listing.id}
          listing={patches[listing.id] ?? listing}
          highlighted={listing.id === highlighted}
          changed={(result) => setPatches((current) => ({ ...current, [result.id]: result }))}
        />
      ))}
      <VenueFeedback error={moreError} />
      {nextCursor ? (
        <button
          type="button"
          className="hooma-touch-action"
          disabled={pending}
          onClick={() => void more()}
        >
          {t(pending ? "loading" : "more")}
        </button>
      ) : null}
    </>
  );
}
