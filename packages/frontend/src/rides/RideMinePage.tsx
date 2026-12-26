import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useIdentityScope } from "../identity-scope";
import { ActiveRideCard } from "./mine/ActiveRideCard";
import { MyOfferCard, MyRequestCard, MyResponseCard, MyTripCard } from "./mine/HistoryCards";
import { RideTabs, rideTabPanel } from "./RideTabs";
import { RidePageHead } from "./RidePageHead";
import {
  MINE_SECTIONS,
  rideMineCountLabel,
  type MineCollection,
  type MineSection,
} from "./mine/ride-mine-model";
import { useRideMine, type RideMineState } from "./mine/useRideMine";

/** The member's own Rides belong to one account: a different identity gets a fresh page, never the old history. */
export function RideMinePage() {
  const scope = useIdentityScope();
  return <RideMineContent key={scope ?? "anonymous"} />;
}

function RideMineContent() {
  const state = useRideMine();
  const [section, setSection] = useState<MineSection>("active");
  return (
    <div className="hooma-lane--content">
      <section className="ride-page" aria-label="My Rides">
        <RidePageHead title="My Rides" />
        <RideTabs
          id="ride-mine"
          label="My Rides"
          tabs={MINE_SECTIONS}
          selected={section}
          onSelect={setSection}
        />
        {state.error ? (
          <p className="ride-state error" role="alert">
            {state.error}
          </p>
        ) : null}
        <div className="ride-mine-panel" {...rideTabPanel("ride-mine", section)}>
          {section === "active" ? (
            <ActiveRides state={state} />
          ) : (
            <History state={state} collection={section} />
          )}
        </div>
      </section>
    </div>
  );
}

function PanelHeading({
  section,
  count,
}: {
  readonly section: MineSection;
  readonly count: string;
}) {
  return (
    <div className="ride-mine-panel__head">
      <h2 className="ride-heading">{MINE_SECTIONS.find(({ key }) => key === section)?.label}</h2>
      {count ? <span className="ride-mine-panel__count">{count}</span> : null}
    </div>
  );
}

function ActiveRides({ state }: { readonly state: RideMineState }) {
  const { rides, truncated, status } = state.active;
  return (
    <>
      <PanelHeading
        section="active"
        count={rides.length ? rideMineCountLabel(rides.length, truncated) : ""}
      />
      {rides.map((ride) => (
        <ActiveRideCard
          key={`${ride.role}:${ride.requestId}`}
          ride={ride}
          now={state.clock}
          busy={state.busyRequestId === ride.requestId}
          onLifecycle={(action) => void state.updateRequestLifecycle(ride.requestId, action)}
        />
      ))}
      {status === "loading" ? <p className="ride-state">Loading Active Rides...</p> : null}
      {status === "error" ? (
        <p className="ride-state" role="alert">
          Active Rides could not be loaded. Try again shortly.
        </p>
      ) : null}
      {status === "ready" && !rides.length ? (
        <div className="ride-state">
          <p>No active Rides. A Ride appears here once a driver is accepted.</p>
          <Link className="ride-button" to="/rides/request">
            Request a Ride
          </Link>
        </div>
      ) : null}
    </>
  );
}

const EMPTY_TEXT: Record<MineCollection, string> = {
  offers: "No Ride offers yet.",
  requests: "No Ride requests yet.",
  responses: "No responses to passenger requests yet.",
  participations: "No passenger trips yet.",
};

function History({
  state,
  collection,
}: {
  readonly state: RideMineState;
  readonly collection: MineCollection;
}) {
  const { items, nextCursor } = state.collections[collection];
  const failed = collection === "responses" && state.responsesError;
  const activeRole = { requests: "PASSENGER", responses: "DRIVER" }[collection as string];
  const loadingMore = state.isLoadingMore(collection);
  if (state.loading)
    return (
      <>
        <PanelHeading section={collection} count="" />
        <p className="ride-state">Loading My Rides...</p>
      </>
    );
  return (
    <>
      <PanelHeading
        section={collection}
        count={failed ? "" : rideMineCountLabel(items.length, Boolean(nextCursor))}
      />
      {failed ? (
        <p className="ride-state error" role="alert">
          {state.responsesError}
        </p>
      ) : null}
      {historyCards(state, collection)}
      {!failed && !items.length ? (
        <p className="ride-state">
          {state.active.rides.some((ride) => ride.role === activeRole)
            ? "Your current Ride is in Active Rides."
            : EMPTY_TEXT[collection]}
        </p>
      ) : null}
      {nextCursor ? (
        <button
          className="ride-button"
          type="button"
          disabled={loadingMore}
          onClick={() => void state.loadMore(collection)}
        >
          {loadingMore ? "Loading…" : "Load more Ride history"}
        </button>
      ) : null}
    </>
  );
}

function historyCards(state: RideMineState, collection: MineCollection): ReactNode {
  const { offers, requests, responses, participations } = state.collections;
  switch (collection) {
    case "offers":
      return offers.items.map((offer) => <MyOfferCard key={offer.id} offer={offer} />);
    case "requests":
      return requests.items.map((request) => (
        <MyRequestCard
          key={request.id}
          request={request}
          now={state.clock}
          busy={state.busyRequestId === request.id}
          onLifecycle={(action) => void state.updateRequestLifecycle(request.id, action)}
        />
      ));
    case "responses":
      return responses.items.map((response) => (
        <MyResponseCard key={response.id} response={response} now={state.clock} />
      ));
    case "participations":
      return participations.items.map((participation) => (
        <MyTripCard key={participation.id} participation={participation} />
      ));
  }
}
