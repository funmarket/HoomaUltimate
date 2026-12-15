import { useCallback, useEffect, useMemo, useState } from "react";
import { createRideDriverCardAdminApi } from "@hooma/frontend/admin";
import { HoomaApiError, useHoomaFrontend, useIdentityScope } from "@hooma/frontend/shell";
import type {
  RideDriverDisplayReviewPage,
  RideDriverReportAdminPage,
  RideDriverRegistrationSlot,
} from "@hooma/contracts/rides";

const EVIDENCE_SLOTS: readonly RideDriverRegistrationSlot[] = [
  "FRONT",
  "REAR",
  "LEFT",
  "RIGHT",
  "PLATE",
  "FACE",
];
type LoadState = "loading" | "ready" | "error";

export function RideDriverSafetyWorkspace() {
  const accountId = useIdentityScope();
  if (accountId === null) return null;
  return <RideDriverSafetySession key={accountId} />;
}

function RideDriverSafetySession() {
  const [denied, setDenied] = useState(false);
  const deny = useCallback(() => setDenied(true), []);
  if (denied) {
    return (
      <div className="auth-card" role="alert">
        <p>App Admin access is required to review Ride safety.</p>
        <button className="admin-button" type="button" onClick={() => setDenied(false)}>
          Retry
        </button>
      </div>
    );
  }
  return <RideDriverSafetyReview onAccessDenied={deny} />;
}

function RideDriverSafetyReview({ onAccessDenied }: { readonly onAccessDenied: () => void }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideDriverCardAdminApi(transport), [transport]);
  const [reports, setReports] = useState<RideDriverReportAdminPage | null>(null);
  const [displayReview, setDisplayReview] = useState<RideDriverDisplayReviewPage | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [error, setError] = useState("");
  const [reviewing, setReviewing] = useState("");
  const [selectedEvidence, setSelectedEvidence] = useState("");
  const [loadingMoreReports, setLoadingMoreReports] = useState(false);
  const [loadingMoreDisplay, setLoadingMoreDisplay] = useState(false);

  const showError = useCallback(
    (reason: unknown, fallback: string) => {
      if (reason instanceof HoomaApiError && (reason.status === 401 || reason.status === 403)) {
        onAccessDenied();
        return;
      }
      setError(protectedError(reason, fallback));
    },
    [onAccessDenied, protectedError],
  );

  const load = useCallback(async () => {
    setState("loading");
    setError("");
    try {
      const [nextReports, nextDisplayReview] = await Promise.all([
        api.reports(),
        api.displayReview(),
      ]);
      setReports(nextReports);
      setDisplayReview(nextDisplayReview);
      setState("ready");
    } catch (reason) {
      showError(reason, "Unable to load Ride safety review");
      setState("error");
    }
  }, [api, showError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function reviewReport(id: string) {
    setReviewing(id);
    setError("");
    try {
      await api.reviewReport(id);
      setReports((page) =>
        page ? { ...page, items: page.items.filter((item) => item.id !== id) } : page,
      );
    } catch (reason) {
      showError(reason, "Unable to record this review");
    } finally {
      setReviewing("");
    }
  }

  async function moreReports() {
    if (!reports?.nextCursor) return;
    setLoadingMoreReports(true);
    try {
      const page = await api.reports(reports.nextCursor);
      setReports((current) =>
        current ? { ...page, items: [...current.items, ...page.items] } : page,
      );
    } catch (reason) {
      showError(reason, "Unable to load more reports");
    } finally {
      setLoadingMoreReports(false);
    }
  }

  async function moreDisplayReview() {
    if (!displayReview?.nextCursor) return;
    setLoadingMoreDisplay(true);
    try {
      const page = await api.displayReview(displayReview.nextCursor);
      setDisplayReview((current) =>
        current ? { ...page, items: [...current.items, ...page.items] } : page,
      );
    } catch (reason) {
      showError(reason, "Unable to load more display reviews");
    } finally {
      setLoadingMoreDisplay(false);
    }
  }

  async function approve(
    userId: string,
    slot: Exclude<RideDriverRegistrationSlot, "PLATE">,
    reviewRevision: string,
    file?: File,
  ) {
    if (!file) return;
    setReviewing(`${userId}:${slot}`);
    setError("");
    try {
      await api.approveDisplay(userId, slot, reviewRevision, file);
      await load();
      setSelectedEvidence(userId);
    } catch (reason) {
      showError(reason, "Unable to save the approved display image");
    } finally {
      setReviewing("");
    }
  }

  return (
    <div className="ride-driver-safety-workspace">
      {state === "loading" ? <p role="status">Loading Ride review queues…</p> : null}
      {error ? (
        <div className="auth-card" role="alert">
          <p>{error}</p>
          <button className="admin-button" type="button" onClick={() => void load()}>
            Retry
          </button>
        </div>
      ) : null}

      <section className="admin-card">
        <header>
          <div>
            <p className="eyebrow">PRIVATE · APP ADMIN</p>
            <h2>Driver reports</h2>
          </div>
          <span>{reports?.items.length ?? 0} pending</span>
        </header>
        <p className="muted">
          Reports are allegations until reviewed. Marking one reviewed records triage only and does
          not issue a warning, strike, or driving restriction.
        </p>
        {!reports?.items.length && state === "ready" ? (
          <p className="muted">No pending driver reports.</p>
        ) : null}
        {reports?.items.map((item) => (
          <article className="ride-admin-report" key={item.id}>
            <div>
              <strong>{item.category.replaceAll("_", " ")}</strong>
              <span>{new Date(item.createdAt).toLocaleString()}</span>
            </div>
            <p>{item.description}</p>
            <p className="muted">
              Reported by @{item.reporter.username} · Driver @{item.driver.username} ·{" "}
              {item.context.rideLabel}
            </p>
            <button
              className="admin-button"
              type="button"
              disabled={reviewing === item.id}
              onClick={() => void reviewReport(item.id)}
            >
              {reviewing === item.id ? "Saving…" : "Mark reviewed"}
            </button>
          </article>
        ))}
        {reports?.nextCursor ? (
          <button
            className="admin-button"
            type="button"
            disabled={loadingMoreReports}
            onClick={() => void moreReports()}
          >
            {loadingMoreReports ? "Loading…" : "Show more reports"}
          </button>
        ) : null}
      </section>

      <section className="admin-card">
        <header>
          <div>
            <p className="eyebrow">PRIVATE EVIDENCE · APP ADMIN</p>
            <h2>Driver Card display review</h2>
          </div>
          <span>{displayReview?.items.length ?? 0} pending</span>
        </header>
        <p className="muted">
          Inspect private originals, then upload a separate privacy-safe derivative. Blur or mask
          every visible registration plate in vehicle images. The uploaded derivative is the only
          version passengers can receive.
        </p>
        {!displayReview?.items.length && state === "ready" ? (
          <p className="muted">No display photos are waiting for review.</p>
        ) : null}
        {displayReview?.items.map((driver) => (
          <article className="ride-admin-display" key={driver.userId}>
            <strong>
              {driver.vehicle.make} {driver.vehicle.model} · {driver.vehicle.year} ·{" "}
              {driver.vehicle.color}
            </strong>
            <p>
              Registration: {driver.registrationCountry} · {driver.registrationPlate}
            </p>
            <button
              className="admin-button"
              type="button"
              onClick={() =>
                setSelectedEvidence((id) => (id === driver.userId ? "" : driver.userId))
              }
            >
              {selectedEvidence === driver.userId
                ? "Hide private evidence"
                : "Inspect private evidence"}
            </button>
            {selectedEvidence === driver.userId ? (
              <div className="ride-admin-evidence-grid">
                {EVIDENCE_SLOTS.map((slot) => (
                  <figure key={slot}>
                    <img
                      src={api.evidenceUrl(driver.userId, slot, driver.reviewRevision)}
                      alt={`Private ${slot.toLowerCase()} registration evidence`}
                      loading="lazy"
                    />
                    <figcaption>
                      {slot}
                      {slot !== "PLATE" ? (
                        driver.evidence.find((item) => item.slot === slot)?.approved ? (
                          <span> · Approved</span>
                        ) : (
                          <label className="admin-button">
                            Upload privacy-safe {slot.toLowerCase()} copy
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              onChange={(event) =>
                                void approve(
                                  driver.userId,
                                  slot,
                                  driver.reviewRevision,
                                  event.currentTarget.files?.[0],
                                )
                              }
                            />
                          </label>
                        )
                      ) : (
                        " · private evidence only"
                      )}
                    </figcaption>
                  </figure>
                ))}
                {reviewing.startsWith(`${driver.userId}:`) ? (
                  <p role="status">Processing approved display version…</p>
                ) : null}
              </div>
            ) : null}
          </article>
        ))}
        {displayReview?.nextCursor ? (
          <button
            className="admin-button"
            type="button"
            disabled={loadingMoreDisplay}
            onClick={() => void moreDisplayReview()}
          >
            {loadingMoreDisplay ? "Loading…" : "Show more Driver Cards"}
          </button>
        ) : null}
      </section>
    </div>
  );
}
