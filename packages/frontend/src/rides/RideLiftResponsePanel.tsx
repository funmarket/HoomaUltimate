import { useEffect, useMemo, useState } from "react";
import type {
  RideLiftResponseForOwner,
  RideLiftResponseForResponder,
} from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { createRideApi } from "./api";

const STATUS_COPY: Record<RideLiftResponseForResponder["status"], string> = {
  PENDING: "Your lift reply is waiting for the requester.",
  ACCEPTED: "The requester accepted your lift.",
  DECLINED: "The requester chose someone else for this Ride.",
  WITHDRAWN: "You withdrew your lift reply.",
  SUPERSEDED: "This Ride was matched with another lift.",
};

/**
 * Lift replies for one Ride request. The owner sees and decides replies; an eligible
 * responder replies or withdraws. Replies never reveal exact pickup or contact details.
 */
export function RideLiftResponsePanel({
  requestId,
  isOwner,
  open,
  onChanged,
}: {
  readonly requestId: string;
  readonly isOwner: boolean;
  /** True only for an OPEN, unexpired request. Closed requests show no actions. */
  readonly open: boolean;
  readonly onChanged: () => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [mine, setMine] = useState<RideLiftResponseForResponder | null | "hidden">("hidden");
  const [owned, setOwned] = useState<RideLiftResponseForOwner[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setError("");
    if (isOwner) {
      api
        .listLiftResponses(requestId)
        .then((responses) => active && setOwned(Array.isArray(responses) ? responses : []))
        .catch((reason: unknown) => {
          if (active) setError(protectedError(reason, "Lift replies could not be loaded"));
        });
    } else if (open) {
      api
        .liftResponseMine(requestId)
        .then((response) => active && setMine(response))
        .catch((reason: unknown) => {
          // Signed-out and not-visible viewers simply see no lift section.
          if (!active) return;
          if (reason instanceof HoomaApiError && (reason.status === 401 || reason.status === 404))
            setMine("hidden");
          else setError(protectedError(reason, "Your lift reply could not be loaded"));
        });
    }
    return () => {
      active = false;
    };
  }, [api, isOwner, open, protectedError, requestId, reload]);

  async function run(action: () => Promise<unknown>, fallback: string) {
    setBusy(true);
    setError("");
    try {
      await action();
      setReload((value) => value + 1);
      onChanged();
    } catch (reason) {
      setError(protectedError(reason, fallback));
    } finally {
      setBusy(false);
    }
  }

  if (isOwner) {
    if (owned.length === 0 && !error) return null;
    const accepted = owned.some((response) => response.status === "ACCEPTED");
    return (
      <section className="ride-lift-responses" aria-label="Lift replies">
        <h2>Lift replies</h2>
        {error ? <p className="ride-state panel error">{error}</p> : null}
        <ul className="ride-lift-responses__list">
          {owned.map((response) => (
            <li key={response.id}>
              <span>{response.responder.displayName}</span>{" "}
              <span className="muted">{STATUS_COPY[response.status]}</span>
              {response.status === "PENDING" && open ? (
                <span className="ride-actions">
                  <button
                    className="ride-button"
                    disabled={busy || accepted}
                    onClick={() =>
                      void run(
                        () => api.decideLiftResponse(requestId, response.id, "accept"),
                        "Lift reply could not be accepted",
                      )
                    }
                  >
                    Accept lift
                  </button>
                  <button
                    className="ride-button"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () => api.decideLiftResponse(requestId, response.id, "decline"),
                        "Lift reply could not be declined",
                      )
                    }
                  >
                    Decline
                  </button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    );
  }

  if (!open || mine === "hidden")
    return error ? <p className="ride-state panel error">{error}</p> : null;

  return (
    <section className="ride-lift-responses" aria-label="Your lift reply">
      {error ? <p className="ride-state panel error">{error}</p> : null}
      {mine === null ? (
        <button
          className="ride-button"
          disabled={busy}
          onClick={() =>
            void run(() => api.createLiftResponse(requestId), "Your lift reply could not be sent")
          }
        >
          I can give you a lift
        </button>
      ) : mine ? (
        <>
          <p>{STATUS_COPY[mine.status]}</p>
          {mine.status === "PENDING" ? (
            <button
              className="ride-button"
              disabled={busy}
              onClick={() =>
                void run(
                  () => api.withdrawLiftResponse(requestId),
                  "Your lift reply could not be withdrawn",
                )
              }
            >
              Withdraw reply
            </button>
          ) : null}
        </>
      ) : (
        <p className="muted">Loading your lift reply…</p>
      )}
    </section>
  );
}
