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
  // A driver chooses who sees their number on an Offer; a passenger chooses on either kind.
  const canChoose =
    available && (viewer === "PASSENGER" || (viewer === "DRIVER" && kind === "offers"));
  if (!contacts.length && !canChoose) return null;

  const choose = async (share: boolean) => {
    setBusy(true);
    setError("");
    try {
      if (viewer === "DRIVER") await api.showToMembers(rideId, share);
      else await api.shareWithDriver(kind, rideId, share);
      reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update your choice");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="ride-form panel" aria-label="Phone numbers">
        <h3>Phone numbers</h3>
        {verified ? <HoomaVerified /> : null}
        {contacts.map((contact) => (
          <p key={`${contact.role}:${contact.phone}`}>
            {contact.role === "DRIVER" ? "Driver" : "Passenger"}: {contact.name}{" "}
            <a className="ride-phone-link" href={`tel:${contact.phone}`}>
              {contact.phone}
            </a>{" "}
            <a
              className="ride-phone-link"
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
            {viewer === "DRIVER"
              ? sharing
                ? "Hide my number from other members"
                : "Show my number to all members"
              : sharing
                ? "Stop sharing my number"
                : "Share my number with my driver"}
          </button>
        ) : null}
        {error ? <p className="error">{error}</p> : null}
      </section>
      {canChoose && !verified ? (
        <RidePhoneVerify
          reason={viewer === "DRIVER" ? "driver" : "passenger"}
          onVerified={reload}
        />
      ) : null}
    </>
  );
}
