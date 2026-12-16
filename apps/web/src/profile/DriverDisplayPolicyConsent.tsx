import { useEffect, useState } from "react";
import {
  RIDE_DRIVER_DISPLAY_POLICY_VERSION,
  type RideDriverRegistration,
} from "@hooma/contracts/rides";
import type { createRideApi } from "@hooma/frontend/profile";

export function DriverDisplayPolicyConsent({
  rideApi,
}: {
  readonly rideApi: ReturnType<typeof createRideApi>;
}) {
  const [open, setOpen] = useState(false);
  const [registration, setRegistration] = useState<RideDriverRegistration | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setRegistration(null);
    setError("");
    void rideApi
      .getDriverRegistration(controller.signal)
      .then(
        (value) => {
          if (!active) return;
          setRegistration(value);
          setAccepted(false);
        },
        () => {
          if (active) setError("We could not load your Driver Card privacy settings.");
        },
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [open, rideApi]);

  async function updateConsent(next: boolean) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      setRegistration(await rideApi.setDriverDisplayConsent(next));
      setAccepted(false);
    } catch {
      setError("We could not save this privacy choice. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const currentConsent =
    registration?.displayPolicyVersion === RIDE_DRIVER_DISPLAY_POLICY_VERSION &&
    registration.displayPolicyAcceptedAt !== null;

  return (
    <details
      className="driver-display-policy"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Passenger display privacy</summary>
      {loading ? <p role="status">Loading privacy settings…</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      {!loading && registration && !registration.complete ? (
        <p className="muted">Complete your Driver Card before choosing to share display details.</p>
      ) : null}
      {!loading && registration?.complete && currentConsent ? (
        <div>
          <p>
            Your consent is active. App Admin reviews separate display copies before they are shown
            to a confirmed Ride passenger. Registration photos stay private. The matched passenger
            can see your full plate; public displays use masked plate details and approved photos.
          </p>
          <p className="muted">
            {registration.photos.filter((photo) => photo.displayApproved).length} display photos
            approved
          </p>
          <button type="button" disabled={saving} onClick={() => void updateConsent(false)}>
            {saving ? "Saving…" : "Stop sharing Driver Card details"}
          </button>
        </div>
      ) : null}
      {!loading && registration?.complete && !currentConsent ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void updateConsent(true);
          }}
        >
          <p>
            Only a passenger with a confirmed Ride commitment can see your approved display details.
            App Admin can review your registration evidence and full plate. The passenger sees
            separately approved photos and your full plate for pickup identification; public views
            mask the plate and use only approved, plate-safe photos. Your original registration
            evidence is never shared with passengers.
          </p>
          <label>
            <input
              type="checkbox"
              required
              checked={accepted}
              onChange={(event) => setAccepted(event.currentTarget.checked)}
            />
            I accept the Driver Card passenger display policy.
          </label>
          <button type="submit" disabled={!accepted || saving}>
            {saving ? "Saving…" : "Accept display policy"}
          </button>
        </form>
      ) : null}
    </details>
  );
}
