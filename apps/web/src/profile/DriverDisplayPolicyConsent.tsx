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
            Your consent is active. A passenger whose Ride you have accepted sees your Driver Card:
            the selfie and front car photo you took, your vehicle and full plate. Other car sides
            appear only after App Admin review, and public displays use only approved, plate-safe
            photos.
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
            Only a passenger whose Ride you have accepted sees your Driver Card. It shows the selfie
            and front car photo you took at registration, your vehicle and your full plate. Your
            plate photo and other sides are not shared unless App Admin approves a separate copy.
            App Admin can review your registration evidence. Public views mask the plate and use
            only approved, plate-safe photos.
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
