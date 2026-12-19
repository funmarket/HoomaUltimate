import { ActiveRideRow } from "./ActiveRideRow";
import { RideMineTabs, rideMineCountLabel } from "./RideMineTabs";
import { useIdentityScope } from "../identity-scope";

/** The member's own Rides belong to one account: a different identity gets a fresh page, never the old history. */
import {
  RideMineOffersPanel,
  RideMineParticipationsPanel,
  RideMineRequestsPanel,
  RideMineResponsesPanel,
} from "./RideMinePanels";
import { useRideMine } from "./use-ride-mine";

export function RideMinePage() {
  const scope = useIdentityScope();
  return <RideMineContent key={scope ?? "anonymous"} />;
}

function RideMineContent() {
  const draft = useRideMine();
  const {
    loading,
    error,
    busyRequestId,
    category,
    setCategory,
    updateRequestLifecycle,
    tabs,
    activeRides,
    activeRidesTruncated,
  } = draft;

  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-mine">
        <header className="ride-section-header panel">
          <p className="eyebrow">MY RIDES</p>
          <h1>Your Ride activity</h1>
          <p>Your offers, requests and trips — all in one place.</p>
        </header>

        {loading ? <p className="ride-state panel">Loading My Rides...</p> : null}
        {error ? <p className="ride-state panel error">{error}</p> : null}

        {!loading ? (
          <>
            {activeRides.length > 0 ? (
              <section className="ride-home-panel panel" aria-label="Active Rides">
                <div className="ride-active-heading">
                  <p className="eyebrow">Active Rides</p>
                  <span className="ride-count-badge">
                    {rideMineCountLabel(activeRides.length, activeRidesTruncated)}
                  </span>
                </div>
                <div className="ride-active-list">
                  {activeRides.map((ride) => (
                    <ActiveRideRow
                      ride={ride}
                      key={`${ride.role}:${ride.requestId}`}
                      actions={
                        ride.role === "PASSENGER" ? (
                          <>
                            <button
                              className="ride-button"
                              type="button"
                              disabled={busyRequestId === ride.requestId}
                              data-light-action="danger"
                              onClick={() => void updateRequestLifecycle(ride.requestId, "cancel")}
                            >
                              Cancel request
                            </button>
                            <button
                              className="ride-button"
                              type="button"
                              disabled={busyRequestId === ride.requestId}
                              onClick={() =>
                                void updateRequestLifecycle(ride.requestId, "complete")
                              }
                            >
                              Mark fulfilled
                            </button>
                          </>
                        ) : undefined
                      }
                    />
                  ))}
                </div>
              </section>
            ) : null}

            <section className="ride-home-panel panel">
              <p className="eyebrow">Ride history</p>
              <RideMineTabs tabs={tabs} selected={category} onSelect={setCategory} />
              <div
                id="ride-mine-panel"
                role="tabpanel"
                aria-labelledby={`ride-mine-tab-${category}`}
              >
                {category === "offers" ? <RideMineOffersPanel draft={draft} /> : null}
                {category === "requests" ? <RideMineRequestsPanel draft={draft} /> : null}
                {category === "responses" ? <RideMineResponsesPanel draft={draft} /> : null}
                {category === "participations" ? (
                  <RideMineParticipationsPanel draft={draft} />
                ) : null}
              </div>
            </section>
          </>
        ) : null}
      </section>
    </div>
  );
}
