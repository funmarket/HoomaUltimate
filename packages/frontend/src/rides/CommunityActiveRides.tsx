import { useIdentityScope } from "../identity-scope";
import { ActiveRideRow } from "./ActiveRideRow";
import { useActiveRides } from "./useActiveRides";

export function CommunityActiveRides() {
  const accountId = useIdentityScope();
  return accountId ? <ActiveRideList key={accountId} /> : null;
}

function ActiveRideList() {
  const { rides } = useActiveRides();
  if (rides.length === 0) return null;
  return (
    <div className="hooma-lane--content">
      <div className="ride-active-list" aria-label="Your Ride">
        {rides.map((ride) => (
          <ActiveRideRow key={`${ride.role}:${ride.requestId}`} ride={ride} />
        ))}
      </div>
    </div>
  );
}
