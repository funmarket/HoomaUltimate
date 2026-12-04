import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  STADIUM_EVIDENCE_MAX_LENGTH,
  STADIUM_EVIDENCE_MIN_LENGTH,
  STADIUM_PLACE_QUERY_MAX_LENGTH,
  STADIUM_PLACE_QUERY_MIN_LENGTH,
  STADIUM_SOURCE_URL_MAX_LENGTH,
  stadiumSourceUrlSchema,
  stadiumSubmissionSchema,
  type StadiumPlaceOption,
  type StadiumReviewItem,
} from "@hooma/contracts/places";
import type { ModerationDecisionInput } from "@hooma/contracts/platform-admin";
import type { PlatformAdminApi } from "@hooma/frontend";
import "./stadium-catalogue.css";

const ACTION = "hooma-outline-control hooma-action";
const PRIMARY = `${ACTION} hooma-outline-control--primary`;
const DANGER = `${ACTION} hooma-outline-control--danger`;

type Decision = ModerationDecisionInput["decision"];
type LoadState = "idle" | "loading" | "ready" | "error";

const statuses = { PENDING: "Pending", APPROVED: "Approved", REJECTED: "Rejected" } as const;

function isActivePlace(place: StadiumPlaceOption): boolean {
  return place.moderationStatus === "APPROVED" && place.archivedAt === null;
}

function placeStatus(place: StadiumPlaceOption): string {
  return place.archivedAt ? "Archived" : statuses[place.moderationStatus];
}

function hasValidCoordinates({ latitude, longitude }: StadiumPlaceOption): boolean {
  return (
    latitude !== null &&
    longitude !== null &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  );
}

function StadiumReviewCard({
  item,
  disabled,
  onDecision,
}: {
  readonly item: StadiumReviewItem;
  readonly disabled: boolean;
  readonly onDecision: (decision: Decision, note: string) => void;
}) {
  const [note, setNote] = useState("");
  return (
    <article
      className="admin-data-row stadium-catalogue-card"
      aria-label={`${item.place.name} classification`}
    >
      <h3>{item.place.name}</h3>
      <p>
        {item.place.address}
        {item.place.city ? ` · ${item.place.city}` : ""}
      </p>
      <small>Place ID: {item.place.id}</small>
      <p>Stadium classification: {statuses[item.status]}</p>
      <p className="admin-review-evidence">{item.evidence}</p>
      {item.duplicateWarning ? (
        <p role="note">
          Possible duplicate: {item.duplicateWarning.placeId} (
          {item.duplicateWarning.matchedBy.toLowerCase().replaceAll("_", " ")}). Resolve the
          canonical Place before approval.
        </p>
      ) : null}
      {!isActivePlace(item.place) ? (
        <p className="muted">Place is {placeStatus(item.place).toLowerCase()}.</p>
      ) : !hasValidCoordinates(item.place) ? (
        <p className="muted">
          Valid Place coordinates are required for Match Day Ride eligibility.
        </p>
      ) : null}
      {item.reviewedAt ? (
        <p>
          Reviewed:{" "}
          <time dateTime={item.reviewedAt}>{new Date(item.reviewedAt).toLocaleString()}</time>
        </p>
      ) : null}
      {item.reviewNote ? <p className="admin-review-evidence">{item.reviewNote}</p> : null}
      {item.status === "PENDING" ? (
        <>
          <label className="hooma-field">
            Review note (optional)
            <input
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <div className="admin-review-actions">
            <button
              type="button"
              className={PRIMARY}
              disabled={disabled || !isActivePlace(item.place) || item.duplicateWarning !== null}
              onClick={() => onDecision("APPROVE", note)}
            >
              Approve classification
            </button>
            <button
              type="button"
              className={DANGER}
              disabled={disabled}
              onClick={() => onDecision("REJECT", note)}
            >
              Reject classification
            </button>
          </div>
        </>
      ) : null}
    </article>
  );
}

export function StadiumCatalogue({ api }: { readonly api: PlatformAdminApi["stadiums"] }) {
  const [items, setItems] = useState<StadiumReviewItem[]>([]);
  const [reviewState, setReviewState] = useState<LoadState>("loading");
  const [query, setQuery] = useState("");
  const [places, setPlaces] = useState<StadiumPlaceOption[]>([]);
  const [searchState, setSearchState] = useState<LoadState>("idle");
  const [selected, setSelected] = useState<StadiumPlaceOption | null>(null);
  const [draft, setDraft] = useState<{
    placeId: string;
    sourceUrl: string;
    evidence: string;
  } | null>(null);
  const selectedDraft = selected?.id === draft?.placeId ? draft : null;
  const evidence = selectedDraft?.evidence ?? "";
  const sourceUrl = selectedDraft?.sourceUrl ?? "";
  const proposal = selected
    ? stadiumSubmissionSchema.safeParse({ placeId: selected.id, sourceUrl, evidence })
    : null;
  const invalidSource =
    sourceUrl.trim() !== "" && !stadiumSourceUrlSchema.safeParse(sourceUrl).success;
  const [mutating, setMutating] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const listRequest = useRef<AbortController | null>(null);
  const searchRequest = useRef<AbortController | null>(null);
  const mutationInFlight = useRef(false);

  const refreshReviews = useCallback(async () => {
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    setReviewState("loading");
    try {
      const result = await api.list(controller.signal);
      if (controller.signal.aborted) return;
      setItems(result.items);
      setReviewState("ready");
    } catch {
      if (!controller.signal.aborted) setReviewState("error");
    }
  }, [api]);

  useEffect(() => {
    void refreshReviews();
    return () => {
      listRequest.current?.abort();
      searchRequest.current?.abort();
    };
  }, [refreshReviews]);

  function changeQuery(value: string) {
    searchRequest.current?.abort();
    setQuery(value);
    setPlaces([]);
    setSelected(null);
    setSearchState("idle");
  }

  async function findPlaces(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = query.trim();
    if (term.length < STADIUM_PLACE_QUERY_MIN_LENGTH || mutationInFlight.current) return;
    searchRequest.current?.abort();
    const controller = new AbortController();
    searchRequest.current = controller;
    setPlaces([]);
    setSelected(null);
    setSearchState("loading");
    try {
      const result = await api.searchPlaces(term, controller.signal);
      if (controller.signal.aborted) return;
      setPlaces(result.items);
      setSearchState("ready");
    } catch {
      if (!controller.signal.aborted) setSearchState("error");
    }
  }

  async function mutate(operation: () => Promise<unknown>, success: () => void) {
    if (mutationInFlight.current) return;
    mutationInFlight.current = true;
    setMutating(true);
    setFeedback(null);
    try {
      await operation();
      success();
    } catch (error) {
      const conflict =
        error !== null && typeof error === "object" && "status" in error && error.status === 409;
      setFeedback({
        error: true,
        text: conflict
          ? "This Place or classification changed. Check the latest reviews before trying again."
          : "The change could not be confirmed. Check the latest reviews before trying again.",
      });
    } finally {
      await refreshReviews();
      mutationInFlight.current = false;
      setMutating(false);
    }
  }

  function submitProposal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !isActivePlace(selected) || !proposal?.success) return;
    void mutate(
      () => api.propose(proposal.data),
      () => {
        setSelected(null);
        setDraft(null);
        setFeedback({ error: false, text: "Stadium classification submitted for review." });
      },
    );
  }

  function decide(id: string, decision: Decision, note: string) {
    void mutate(
      () => api.decide(id, { decision, ...(note.trim() ? { note: note.trim() } : {}) }),
      () => setFeedback({ error: false, text: "Stadium classification decision saved." }),
    );
  }

  return (
    <section
      id="stadium-catalogue"
      className="admin-panel admin-review-section stadium-catalogue"
      aria-labelledby="stadium-catalogue-heading"
    >
      <div className="section-heading">
        <div>
          <p className="eyebrow">PLACES</p>
          <h2 id="stadium-catalogue-heading">Professional stadium classifications</h2>
        </div>
      </div>
      <p className="muted">
        Review professional football evidence for an existing Place. A stadium classification does
        not open Pitch rentals or bookings.
      </p>
      <form className="admin-row-list" onSubmit={(event) => void findPlaces(event)}>
        <label className="hooma-field">
          Search canonical Places
          <input
            type="search"
            value={query}
            minLength={STADIUM_PLACE_QUERY_MIN_LENGTH}
            maxLength={STADIUM_PLACE_QUERY_MAX_LENGTH}
            disabled={mutating}
            onChange={(event) => changeQuery(event.target.value)}
            placeholder="Place name, address, or ID"
            required
          />
        </label>
        <button className={ACTION} type="submit" disabled={mutating || searchState === "loading"}>
          Search Places
        </button>
      </form>
      {searchState === "loading" ? <p role="status">Searching Places…</p> : null}
      {searchState === "error" ? <p role="alert">Place search is unavailable. Try again.</p> : null}
      {searchState === "ready" && !places.length ? <p role="status">No matching Places.</p> : null}
      {places.length ? (
        <div className="admin-row-list" role="group" aria-label="Matching Places">
          {places.map((place) => (
            <button
              key={place.id}
              className={ACTION}
              type="button"
              disabled={mutating || !isActivePlace(place)}
              aria-label={`Select ${place.name}`}
              aria-describedby={`stadium-place-${place.id}`}
              aria-pressed={selected?.id === place.id}
              onClick={() => setSelected(place)}
            >
              <span>
                {place.name}
                <span className="stadium-place-description" id={`stadium-place-${place.id}`}>
                  {place.address} · {placeStatus(place)} · Place ID: {place.id}
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
      {selected ? (
        <form className="admin-row-list" onSubmit={submitProposal}>
          <p>Selected Place: {selected.name}</p>
          <label className="hooma-field">
            <span id="stadium-source-label">Official source URL</span>
            <input
              type="url"
              maxLength={STADIUM_SOURCE_URL_MAX_LENGTH}
              value={sourceUrl}
              disabled={mutating}
              aria-labelledby="stadium-source-label"
              aria-describedby="stadium-source-guidance"
              aria-invalid={invalidSource}
              onChange={(event) =>
                setDraft({ placeId: selected.id, sourceUrl: event.target.value, evidence })
              }
              required
            />
            <small id="stadium-source-guidance">
              Use a full HTTPS link without credentials. The reviewer must check the source.
            </small>
          </label>
          <label className="hooma-field">
            <span id="stadium-evidence-label">Professional football evidence</span>
            <textarea
              minLength={STADIUM_EVIDENCE_MIN_LENGTH}
              maxLength={STADIUM_EVIDENCE_MAX_LENGTH}
              value={evidence}
              disabled={mutating}
              aria-labelledby="stadium-evidence-label"
              aria-describedby="stadium-evidence-guidance"
              onChange={(event) =>
                setDraft({ placeId: selected.id, sourceUrl, evidence: event.target.value })
              }
              required
            />
            <small id="stadium-evidence-guidance">
              Explain what the source confirms about professional football at this venue.
            </small>
          </label>
          <button className={PRIMARY} type="submit" disabled={mutating || !proposal?.success}>
            Submit for review
          </button>
        </form>
      ) : null}
      {feedback ? <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p> : null}
      <div className="section-heading">
        <h3>Pending reviews and recent history</h3>
        <button
          className={ACTION}
          type="button"
          disabled={mutating || reviewState === "loading"}
          onClick={() => void refreshReviews()}
        >
          Refresh reviews
        </button>
      </div>
      {reviewState === "loading" ? <p role="status">Loading stadium reviews…</p> : null}
      {reviewState === "error" ? (
        <p role="alert">Stadium reviews are unavailable. Refresh to try again.</p>
      ) : null}
      {reviewState === "ready" && items.length === 0 ? (
        <p>No stadium classifications yet.</p>
      ) : null}
      <div className="admin-row-list" aria-busy={reviewState === "loading"}>
        {items.map((item) => (
          <StadiumReviewCard
            key={item.id}
            item={item}
            disabled={mutating || reviewState !== "ready"}
            onDecision={(decision, note) => decide(item.id, decision, note)}
          />
        ))}
      </div>
    </section>
  );
}
