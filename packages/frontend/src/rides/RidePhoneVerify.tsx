import { useEffect, useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { createRidePhoneApi, type RidePhoneStatus } from "./ride-phone-api";

const POLL_MS = 3000;

type Props = {
  readonly reason: "driver" | "passenger";
  readonly onVerified?: () => void;
  /** Writes the member's own confirmed number under the badge. */
  readonly showNumber?: boolean;
};

/** Shown to a member whose number is verified. HOOMA's own number is never written in the app. */
export function HoomaVerified() {
  return <p className="ride-verified">HOOMA VERIFIED</p>;
}

/** Nothing when verification is off. Keyed so one account never sees another's state. */
export function RidePhoneVerify(props: Props) {
  const accountId = useIdentityScope();
  return <VerifyCard key={accountId ?? "guest"} {...props} />;
}

function VerifyCard({ reason, onVerified, showNumber }: Props) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRidePhoneApi(transport), [transport]);
  const [status, setStatus] = useState<RidePhoneStatus | null>(null);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let timer = 0;
    const read = async () => {
      try {
        const next = await api.status(controller.signal);
        if (controller.signal.aborted) return;
        setStatus(next);
        if (next.phone && link) onVerified?.();
        // Only an opened WhatsApp link is waiting for the number to arrive.
        else if (link && !next.phone) timer = window.setTimeout(() => void read(), POLL_MS);
      } catch {
        if (!controller.signal.aborted && link) {
          timer = window.setTimeout(() => void read(), POLL_MS);
        }
      }
    };
    void read();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [api, link, onVerified]);

  if (!status?.available) return null;
  if (status.phone)
    return showNumber ? (
      <>
        <HoomaVerified />
        <p>Your call-back number: {status.phone}. Only accepted passengers see it.</p>
      </>
    ) : (
      <HoomaVerified />
    );

  const start = async () => {
    setError("");
    try {
      setLink((await api.startVerification()).url);
    } catch (reasonFailed) {
      setError(reasonFailed instanceof Error ? reasonFailed.message : "Unable to start");
    }
  };

  return (
    <section className="ride-form panel" aria-label="Verify your WhatsApp number">
      <h3>Verify your WhatsApp number</h3>
      <p>
        {reason === "driver"
          ? "Drivers confirm a number once. Only accepted passengers can see it."
          : "Optional. Verify it if you want to share your number with your driver."}
      </p>
      {link ? (
        <>
          <a
            className="ride-button ride-button--primary"
            href={link}
            target="_blank"
            rel="noopener"
          >
            Open WhatsApp
          </a>
          <p role="status">Send the message as written, then come back here.</p>
        </>
      ) : (
        <button className="ride-button" type="button" onClick={() => void start()}>
          Verify with WhatsApp
        </button>
      )}
      {error ? <p className="error">{error}</p> : null}
    </section>
  );
}
