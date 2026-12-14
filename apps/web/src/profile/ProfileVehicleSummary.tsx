import { useEffect, useMemo, useState } from "react";
import type { RideDriverProfileMine } from "@hooma/contracts/rides";
import { createRideApi, useHoomaFrontend } from "@hooma/frontend/profile";

export function ProfileVehicleSummary() {
  const { transport } = useHoomaFrontend();
  const ride = useMemo(() => createRideApi(transport), [transport]);
  const [expanded, setExpanded] = useState(false);
  const [result, setResult] = useState<RideDriverProfileMine | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!expanded) return;
    let active = true;
    void ride.getDriverProfile().then(
      (value) => {
        if (active) {
          setError(false);
          setResult(value);
        }
      },
      () => {
        if (active) setError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [ride, expanded, attempt]);

  const vehicle = result?.profile;
  return (
    <details
      className="profile-vehicle-summary"
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>My vehicle</summary>
      {error ? (
        <button
          className="profile-text-action"
          type="button"
          onClick={() => {
            setError(false);
            setAttempt((value) => value + 1);
          }}
        >
          Retry vehicle summary
        </button>
      ) : vehicle ? (
        <p>
          {[vehicle.make, vehicle.model, vehicle.year, vehicle.color].filter(Boolean).join(" · ")}
        </p>
      ) : (
        <p role="status">{result ? "No default vehicle saved." : "Loading vehicle…"}</p>
      )}
    </details>
  );
}
