import { Link } from "react-router-dom";
import type { RequestDetail } from "./useRequestDetail";

/** What the passenger may still do with their own Request. */
export function OwnerControls({ detail }: { readonly detail: RequestDetail }) {
  const { item, busy, canEdit, canUpdateLifecycle, driverSelection, requestUnexpired, update } =
    detail;
  if (!item) return null;
  return (
    <section className="ride-card">
      <h2 className="ride-heading">Manage this request</h2>
      <div className="ride-actions">
        {canEdit ? (
          <Link className="ride-button" to={`/rides/requests/${encodeURIComponent(item.id)}/edit`}>
            Edit request
          </Link>
        ) : null}
        {canEdit && !driverSelection ? (
          <button
            className="ride-button"
            type="button"
            disabled={busy}
            onClick={() => void update("match")}
          >
            Mark matched
          </button>
        ) : null}
        {canUpdateLifecycle ? (
          <>
            <button
              className="ride-button"
              type="button"
              disabled={busy}
              onClick={() => void update("complete")}
            >
              Mark fulfilled
            </button>
            <button
              className="ride-button"
              type="button"
              disabled={busy}
              onClick={() => void update("cancel")}
            >
              Cancel request
            </button>
          </>
        ) : null}
        <Link className="ride-button" to="/rides/mine">
          My Rides
        </Link>
      </div>
      {!requestUnexpired && item.status === "OPEN" ? (
        <p className="ride-state">
          This Request has expired and is read-only while expiry processing completes.
        </p>
      ) : null}
    </section>
  );
}
