import type { RideRequestForOwner } from "@hooma/contracts/rides";
import { RideCompensationBadge } from "./RideCompensationBadge";
import { type WritableRideRequestAudienceChoice } from "./ride-request-payload";
import { destinationLabel } from "./ride-view-model";

function audienceSuccessMessage(request: RideRequestForOwner, editing: boolean): string {
  const prefix = editing ? "Your Ride request is updated" : "Your Ride request is live";
  if (request.audience.scope === "GLOBAL") return `${prefix} in Ride.`;
  const count = request.audience.communities.length;
  if (count === 1) {
    return `${prefix} in HOOMA NOW for ${request.audience.communities[0]?.name}.`;
  }
  return `${prefix} in HOOMA NOW for ${count} HOOMAs.`;
}

function savedAudienceLabel(request: RideRequestForOwner): string {
  if (request.audience.scope === "GLOBAL") return "Everyone";
  return request.audience.communities.map((community) => community.name).join(", ");
}

import type { RideRequestDraft } from "./use-ride-request-draft";

export function RideRequestSavedPanel({
  draft,
  savedRequest,
}: {
  readonly draft: RideRequestDraft;
  readonly savedRequest: RideRequestForOwner;
}) {
  const { editing, createAnotherHref } = draft;
  return (
    <section className="ride-created panel">
      <p className="eyebrow">{editing ? "RIDE REQUEST UPDATED" : "RIDE REQUEST CREATED"}</p>
      <h2>{destinationLabel(savedRequest.destination)}</h2>
      <RideCompensationBadge terms={savedRequest.compensationTerms} mode="request" />
      <p>{audienceSuccessMessage(savedRequest, editing)}</p>
      <p>
        {editing
          ? "Your changes are saved."
          : `Your request is live from ${savedRequest.pickupAreaLabel}. You can review or edit it in My Rides.`}
      </p>
      <div className="ride-actions">
        <a className="ride-button ride-button--primary" href="/rides/mine">
          Back to My Rides
        </a>
        {!editing ? (
          <a className="ride-button" href={createAnotherHref}>
            Create another
          </a>
        ) : null}
      </div>
    </section>
  );
}

export function RideRequestAudienceSection({ draft }: { readonly draft: RideRequestDraft }) {
  const {
    editing,
    audienceChoice,
    setAudienceDirty,
    selectedCommunityId,
    setSelectedCommunityId,
    memberships,
    existingRequest,
    selectedMembership,
    communityChoiceAvailable,
    audienceHelp,
    chooseAudience,
  } = draft;
  return (
    <section className="ride-form-section ride-share-with">
      <div className="ride-form-section__header">
        <p className="eyebrow">SHARE WITH</p>
      </div>
      {editing && audienceChoice === "SAVED" && existingRequest ? (
        <p className="ride-audience-current">
          Current saved audience: <strong>{savedAudienceLabel(existingRequest)}</strong>. It stays
          unchanged unless you choose a new option below.
        </p>
      ) : null}
      <label className="ride-field">
        <span>Share with</span>
        <select
          value={audienceChoice}
          onChange={(event) =>
            chooseAudience(event.target.value as WritableRideRequestAudienceChoice)
          }
          aria-describedby="ride-audience-help"
        >
          <option value="GLOBAL">Everyone</option>
          <option value="ONE" disabled={!communityChoiceAvailable}>
            One of my HOOMAs
          </option>
          <option value="ALL_CURRENT" disabled={!communityChoiceAvailable}>
            All my HOOMAs
          </option>
          {audienceChoice === "SAVED" ? (
            <option value="SAVED" disabled>
              Saved audience (unchanged)
            </option>
          ) : null}
        </select>
      </label>
      {audienceChoice === "ONE" ? (
        <label className="ride-field ride-community-select">
          <span>Choose one HOOMA</span>
          <select
            value={selectedMembership ? selectedCommunityId : ""}
            onChange={(event) => {
              setSelectedCommunityId(event.target.value);
              setAudienceDirty(true);
            }}
            disabled={!communityChoiceAvailable}
            required
          >
            <option value="">Choose a HOOMA</option>
            {memberships.map((community) => (
              <option key={community.id} value={community.id}>
                {community.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <p className="ride-audience-note" id="ride-audience-help">
        {audienceHelp}
      </p>
    </section>
  );
}

export function RideRequestPreviewPanel({ draft }: { readonly draft: RideRequestDraft }) {
  const { publicRequests, loadingRequests, previewError } = draft;
  return (
    <section className="ride-request-preview panel">
      <p className="eyebrow">PUBLIC RIDE REQUESTS</p>
      {loadingRequests ? <p className="muted">Loading recent Ride requests...</p> : null}
      {previewError ? <p className="error">{previewError}</p> : null}
      {!loadingRequests && !publicRequests.length ? (
        <p className="muted">No public Ride requests yet.</p>
      ) : null}
      {publicRequests.map((requestItem) => (
        <a
          className="ride-request-row"
          href={`/rides/requests/${encodeURIComponent(requestItem.id)}`}
          key={requestItem.id}
        >
          <strong>{destinationLabel(requestItem.destination)}</strong>
          <span>
            {requestItem.pickupAreaLabel} - {requestItem.passengerCount} passenger
            {requestItem.passengerCount === 1 ? "" : "s"}
          </span>
          <RideCompensationBadge terms={requestItem.compensationTerms} mode="request" />
        </a>
      ))}
    </section>
  );
}
