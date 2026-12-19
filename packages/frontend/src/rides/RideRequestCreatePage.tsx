import type { RideRequestForOwner } from "@hooma/contracts/rides";
import { RideCompensationBadge } from "./RideCompensationBadge";
import { RideCompensationFields } from "./RideCompensationFields";
import { RideChoiceSwitch } from "./RideChoiceSwitch";
import { contextQuery } from "./RideContextSelector";
import { RideDestinationFields } from "./RideDestinationFields";
import { RideSectionHeader } from "./RideSectionHeader";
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

import { useRideRequestDraft } from "./use-ride-request-draft";
import { buildRequestPickupSections } from "./RideRequestPickupSections";

export function RideRequestCreatePage({ requestId }: { readonly requestId?: string }) {
  const draft = useRideRequestDraft(requestId);
  const {
    editing,
    rideContext,
    shortcut,
    createAnotherHref,
    requestCopy,
    direction,
    chooseDirection,
    destination,
    setDestination,
    desiredDepartureAt,
    setDesiredDepartureAt,
    expiresAt,
    setExpiresAt,
    passengerCount,
    setPassengerCount,
    compensation,
    setCompensation,
    note,
    setNote,
    audienceChoice,
    setAudienceDirty,
    selectedCommunityId,
    setSelectedCommunityId,
    memberships,
    existingRequest,
    hoomaPlaces,
    pickMeUp,
    savedRequest,
    publicRequests,
    loadingRequests,
    previewError,
    loadingExisting,
    saving,
    error,
    matchDayRide,
    destinationPolicy,
    selectedMembership,
    communityChoiceAvailable,
    communityAudienceInvalid,
    audienceHelp,
    readOnly,
    chooseAudience,
    submit,
  } = draft;
  const { currentLocationPickup, venueShortcut, ordinaryPickup, journeyEyebrow, pickupVenue } =
    buildRequestPickupSections(draft);

  if (editing && loadingExisting) {
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel">Loading your Ride request...</p>
      </div>
    );
  }

  if (editing && !existingRequest && error) {
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel error">{error}</p>
      </div>
    );
  }

  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-form-page">
        <RideSectionHeader
          showDriveBackLink={!editing}
          eyebrow={editing ? "MY REQUESTS" : requestCopy.eyebrow}
          title={editing ? "Edit Ride request" : requestCopy.title}
          body={
            editing
              ? "Update your Ride request. Changes appear wherever this request is shown."
              : requestCopy.purpose
          }
          actionHref={editing ? "/rides/mine" : `/rides/offers${contextQuery(rideContext)}`}
          actionLabel={editing ? "Back to My Rides" : "Browse offers"}
        />

        {readOnly ? (
          <p className="ride-state panel">
            This Ride request is {existingRequest?.status.toLowerCase()} and is read-only.
          </p>
        ) : null}

        {savedRequest ? (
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
        ) : readOnly ? null : (
          <form className="ride-form ride-form--sectioned panel" onSubmit={submit}>
            {hoomaPlaces && !editing ? (
              <RideChoiceSwitch
                label="HOOMA Places direction"
                selectedId={direction}
                options={[
                  { id: "TO", title: "Ride To HOOMA Places" },
                  { id: "FROM", title: "Pick Up From HOOMA Places" },
                ]}
                onSelect={(id) => chooseDirection(id === "FROM" ? "FROM" : "TO")}
              />
            ) : null}
            {hoomaPlaces && editing ? (
              <p className="ride-shortcut-guidance">
                HOOMA Places direction:{" "}
                <strong>
                  {direction === "TO" ? "Ride To HOOMA Places" : "Pick Up From HOOMA Places"}
                </strong>
                . It is fixed once this Ride request is created.
              </p>
            ) : null}
            {matchDayRide && !editing ? (
              <RideChoiceSwitch
                label="Match Day direction"
                selectedId={direction}
                options={[
                  { id: "TO", title: "To The Game" },
                  { id: "FROM", title: "Off The Game" },
                ]}
                onSelect={(id) => chooseDirection(id === "FROM" ? "FROM" : "TO")}
              />
            ) : null}
            {matchDayRide && editing ? (
              <p className="ride-shortcut-guidance">
                Match Day direction:{" "}
                <strong>{direction === "TO" ? "To The Game" : "Off The Game"}</strong>. It is fixed
                once this Ride request is created.
              </p>
            ) : null}
            <section className="ride-form-section">
              {journeyEyebrow ? <p className="eyebrow">{journeyEyebrow}</p> : null}
              {pickMeUp ? currentLocationPickup : null}
              {pickupVenue}
              {venueShortcut ? null : ordinaryPickup}
              <RideDestinationFields
                destination={destination}
                onChange={setDestination}
                destinationPolicy={destinationPolicy}
                footballScoped={
                  rideContext === "MATCHDAY" && !matchDayRide && !hoomaPlaces && !pickMeUp
                }
                destinationLabel={shortcut === "pick-me-up" ? "Where are you going?" : undefined}
              />
              {venueShortcut ? ordinaryPickup : null}
              <label className="ride-field">
                <span>Desired departure</span>
                <input
                  type="datetime-local"
                  value={desiredDepartureAt}
                  onChange={(event) => setDesiredDepartureAt(event.target.value)}
                  required
                />
              </label>
            </section>
            <section className="ride-form-section">
              <p className="eyebrow">SEATS</p>
              <label className="ride-field">
                <span>Passengers</span>
                <input
                  type="number"
                  min="1"
                  inputMode="numeric"
                  value={passengerCount}
                  onChange={(event) => setPassengerCount(event.target.value)}
                  required
                />
              </label>
            </section>
            <RideCompensationFields
              mode="request"
              value={compensation}
              onChange={setCompensation}
            />
            <section className="ride-form-section ride-share-with">
              <div className="ride-form-section__header">
                <p className="eyebrow">SHARE WITH</p>
              </div>
              {editing && audienceChoice === "SAVED" && existingRequest ? (
                <p className="ride-audience-current">
                  Current saved audience: <strong>{savedAudienceLabel(existingRequest)}</strong>. It
                  stays unchanged unless you choose a new option below.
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
            <section className="ride-form-section">
              <p className="eyebrow">DETAILS</p>
              <label className="ride-field">
                <span>Request expires</span>
                <input
                  type="datetime-local"
                  value={expiresAt}
                  onChange={(event) => setExpiresAt(event.target.value)}
                  required
                />
              </label>
              <label className="ride-field">
                <span>Note</span>
                <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} />
              </label>
            </section>
            {error ? <p className="error">{error}</p> : null}
            <button
              className="ride-button ride-button--primary"
              type="submit"
              data-light-action="positive"
              disabled={saving || communityAudienceInvalid}
            >
              {saving
                ? editing
                  ? "Saving..."
                  : "Creating..."
                : editing
                  ? "Save Ride request"
                  : "Request a Ride"}
            </button>
          </form>
        )}

        {!editing ? (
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
        ) : null}
      </section>
    </div>
  );
}
