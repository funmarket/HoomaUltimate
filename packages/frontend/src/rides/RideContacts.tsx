import { useCallback, useEffect, useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { createRidePhoneApi, type RideContactList } from "./ride-phone-api";
import { HoomaVerified, RidePhoneVerify } from "./RidePhoneVerify";

type Props = {
  readonly kind: "offers" | "requests";
  readonly rideId: string;
  /** Changes whenever the Ride or the member's place on it changes, so numbers are read again. */
  readonly refreshKey: string;
};

/** The numbers this member may see on one Ride, and their own choice to be seen. */
export function RideContacts(props: Props) {
  const accountId = useIdentityScope();
  if (!accountId) return null;
  return <Contacts key={`${accountId}:${props.kind}:${props.rideId}`} {...props} />;
}

function Contacts({ kind, rideId, refreshKey }: Props) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRidePhoneApi(transport), [transport]);
  const [list, setList] = useState<RideContactList | null>(null);
  const [verified, setVerified] = useState(false);
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([api.contacts(kind, rideId, controller.signal), api.status(controller.signal)])
      .then(([contacts, status]) => {
        if (controller.signal.aborted) return;
        setList(contacts);
        setAvailable(status.available);
        setVerified(status.phone !== null);
      })
      .catch(() => {
        // Never keep numbers on screen that could not be confirmed again.
        if (!controller.signal.aborted) setList(null);
      });
    return () => controller.abort();
  }, [api, kind, rideId, refreshKey, revision]);

  if (!list) return null;
  const { viewer, sharing, contacts } = list;
  // Only a passenger has a choice; a driver's number goes to accepted passengers and nobody else.
  const canChoose = available && viewer === "PASSENGER";
  if (!contacts.length && !canChoose) return null;

  const choose = async (share: boolean) => {
    setBusy(true);
    setError("");
    try {
      await api.shareWithDriver(kind, rideId, share);
      reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update your choice");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="ride-card" aria-label="Phone numbers">
        <h2 className="ride-heading">Phone numbers</h2>
        {verified ? <HoomaVerified /> : null}
        {contacts.map((contact) => (
          <p className="ride-card__contact" key={`${contact.role}:${contact.phone}`}>
            <span>
              {contact.role === "DRIVER" ? "Driver" : "Passenger"}: {contact.name}
            </span>
            <a className="ride-link" href={`tel:${contact.phone}`}>
              {contact.phone}
            </a>
            <a
              className="ride-link"
              href={`https://wa.me/${contact.phone.slice(1)}`}
              target="_blank"
              rel="noopener"
            >
              WhatsApp
            </a>
          </p>
        ))}
        {canChoose && verified ? (
          <button
            className="ride-button"
            type="button"
            disabled={busy}
            onClick={() => void choose(!sharing)}
          >
            {sharing ? "Stop sharing my number" : "Share my number with my driver"}
          </button>
        ) : null}
        {error ? <p className="error">{error}</p> : null}
      </section>
      {canChoose && !verified ? <RidePhoneVerify reason="passenger" onVerified={reload} /> : null}
    </>
  );
}
