import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { RideDriverCardContext, RideDriverReportCategory } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { createRideApi } from "./api";

const CATEGORIES: readonly { value: RideDriverReportCategory; label: string }[] = [
  { value: "DANGEROUS_DRIVING", label: "Dangerous driving" },
  { value: "HARASSMENT", label: "Harassment" },
  { value: "VEHICLE_MISMATCH", label: "Vehicle mismatch" },
  { value: "OTHER", label: "Other" },
];

export function RideDriverCardButton({ context }: { readonly context: RideDriverCardContext }) {
  const scope = useIdentityScope();
  if (scope === null) return null;
  const contextId =
    context.kind === "OFFER_PARTICIPATION" ? context.participationId : context.responseId;
  return (
    <RideDriverCardContent
      key={JSON.stringify([scope, context.kind, contextId])}
      context={context}
    />
  );
}

function RideDriverCardContent({ context }: { readonly context: RideDriverCardContext }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const contextKind = context.kind;
  const contextId =
    context.kind === "OFFER_PARTICIPATION" ? context.participationId : context.responseId;
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<Awaited<ReturnType<typeof api.getDriverCard>> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reporting, setReporting] = useState(false);
  const [category, setCategory] = useState<RideDriverReportCategory>("DANGEROUS_DRIVING");
  const [description, setDescription] = useState("");
  const [reportMessage, setReportMessage] = useState("");
  const reportController = useRef<AbortController | null>(null);

  // The keyed account/commitment boundary discards every private state value. Cancel its
  // asynchronous work synchronously on removal; abort does not undo a committed server report.
  useLayoutEffect(
    () => () => {
      reportController.current?.abort();
      reportController.current = null;
    },
    [],
  );

  useLayoutEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setCard(null);
    const readContext =
      contextKind === "OFFER_PARTICIPATION"
        ? ({ kind: contextKind, participationId: contextId } as const)
        : ({ kind: contextKind, responseId: contextId } as const);
    void api
      .getDriverCard(readContext, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setCard(value);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          setError(protectedError(reason, "Unable to load this Driver Card"));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [api, contextId, contextKind, open, protectedError]);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  async function submitReport() {
    if (reportController.current) return;
    const controller = new AbortController();
    reportController.current = controller;
    setReporting(true);
    setError("");
    try {
      const receipt = await api.reportDriver(context, { category, description }, controller.signal);
      if (controller.signal.aborted) return;
      setReportMessage(
        receipt.status === "ALREADY_SUBMITTED"
          ? "You have already reported this completed Ride."
          : "Your report was sent privately to HOOMA App Admin for review.",
      );
      setCard((value) => (value ? { ...value, hasReported: true, canReport: false } : value));
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(protectedError(reason, "Unable to submit your report. Try again."));
    } finally {
      if (reportController.current === controller) {
        reportController.current = null;
        if (!controller.signal.aborted) setReporting(false);
      }
    }
  }

  return (
    <>
      <button
        className="ride-button ride-driver-card-trigger"
        type="button"
        onClick={() => setOpen(true)}
      >
        Driver Card
      </button>
      {open ? (
        <div
          className="ride-driver-card-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <section
            className="ride-driver-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ride-driver-card-title"
          >
            <button
              className="ride-driver-card-close"
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Driver Card"
            >
              ×
            </button>
            {loading ? <p role="status">Loading Driver Card…</p> : null}
            {error ? (
              <p className="ride-state panel error" role="alert">
                {error}
              </p>
            ) : null}
            {card ? (
              <>
                <p className="eyebrow">HOOMA · DRIVER CARD</p>
                <h2 id="ride-driver-card-title">{card.driver.displayName}</h2>
                <p className="muted">@{card.driver.username} · Ride driver</p>
                <div className="ride-driver-card-stats">
                  <div>
                    <strong>{card.statistics.completedRides ?? "—"}</strong>
                    <span>Completed rides</span>
                  </div>
                  <div>
                    <strong>{card.statistics.confirmedReturningPassengers ?? "—"}</strong>
                    <span>Returning passengers</span>
                  </div>
                  <div>
                    <strong>—</strong>
                    <span>Completion rate</span>
                  </div>
                </div>
                <p className="muted">
                  Ride completion is not a safety confirmation. Historical safety-confirmed ride
                  data is unavailable.
                </p>
                {!card.displayPolicyAccepted ? (
                  <p className="muted">This driver has not enabled passenger display details.</p>
                ) : null}
                <p className="ride-driver-card-vehicle">
                  {card.vehicle.source === "UNAVAILABLE"
                    ? "Vehicle details unavailable"
                    : [card.vehicle.make, card.vehicle.model, card.vehicle.year, card.vehicle.color]
                        .filter(Boolean)
                        .join(" · ")}
                  {card.registrationPlate ? (
                    <>
                      <br />
                      <span>Plate · {card.registrationPlate}</span>
                    </>
                  ) : null}
                </p>
                {card.registrationComplete === true ? (
                  <p className="ride-driver-card-status">Registration complete</p>
                ) : null}
                {card.registrationComplete === false ? (
                  <p className="muted">Driver registration is incomplete.</p>
                ) : null}
                {card.displayPhotos.length ? (
                  <div className="ride-driver-card-photos">
                    {card.displayPhotos.map((photo) => (
                      <img
                        key={photo.slot}
                        src={photo.url}
                        alt={`${photo.slot.toLowerCase()} approved display`}
                        loading="lazy"
                      />
                    ))}
                  </div>
                ) : (
                  <p className="muted">No App Admin approved display photos are available.</p>
                )}
                <div className="ride-actions">
                  {card.canWhistle ? (
                    <a
                      className="ride-button"
                      href={`#ride-whistle-${contextId}`}
                      onClick={() => setOpen(false)}
                    >
                      Open this Ride’s Whistle
                    </a>
                  ) : null}
                  {card.canReport && !card.hasReported ? (
                    <button
                      className="ride-button"
                      type="button"
                      onClick={() => setReporting((value) => !value)}
                    >
                      {reporting ? "Close report" : "Report driver"}
                    </button>
                  ) : null}
                </div>
                {reporting && card.canReport ? (
                  <div className="ride-driver-card-report">
                    <label>
                      Reason
                      <select
                        value={category}
                        onChange={(event) =>
                          setCategory(event.target.value as RideDriverReportCategory)
                        }
                      >
                        {CATEGORIES.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      What happened?
                      <textarea
                        minLength={10}
                        maxLength={2000}
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        required
                      />
                    </label>
                    <p className="muted">
                      Only App Admin can access your report and identity. Reports do not
                      automatically penalize a driver.
                    </p>
                    <button
                      className="ride-button ride-button--primary"
                      type="button"
                      disabled={description.trim().length < 10}
                      onClick={() => void submitReport()}
                    >
                      Send private report
                    </button>
                  </div>
                ) : null}
                {reportMessage ? <p role="status">{reportMessage}</p> : null}
              </>
            ) : null}
          </section>
        </div>
      ) : null}
    </>
  );
}
