import type {
  AdminPitchReviewQueueItem,
  AdminPlaceOwnershipReviewQueueItem,
  AdminPlaceReviewQueueItem,
} from "@hooma/contracts/platform-admin";
import type { AdminGearUpReviewQueueItem } from "@hooma/frontend/admin";
import { AdminIcon } from "./AdminIcons";

type QueueName = "places" | "place-ownership" | "gear-up" | "pitch";
export type QueueLoadState = "loading" | "ready" | "error";
type AdminQueueDisplayItem =
  | AdminPlaceReviewQueueItem
  | AdminPlaceOwnershipReviewQueueItem
  | AdminGearUpReviewQueueItem
  | AdminPitchReviewQueueItem;

export interface AdminQueues {
  places: AdminPlaceReviewQueueItem[];
  "place-ownership": AdminPlaceOwnershipReviewQueueItem[];
  "gear-up": AdminGearUpReviewQueueItem[];
  pitch: AdminPitchReviewQueueItem[];
}

export type AdminQueueStates = Record<QueueName, QueueLoadState>;

function QueueSection({
  id,
  title,
  eyebrow,
  items,
  loadState,
  pendingId,
  decisionsDisabled,
  onDecision,
}: {
  readonly id: string;
  readonly title: string;
  readonly eyebrow: string;
  readonly items: readonly AdminQueueDisplayItem[];
  readonly loadState: QueueLoadState;
  readonly pendingId: string | null;
  readonly decisionsDisabled: boolean;
  readonly onDecision: (id: string, decision: "APPROVE" | "REJECT") => void;
}) {
  return (
    <section className="admin-panel admin-review-section" id={id}>
      <div className="section-heading admin-toolbar">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
        </div>
        <span className="admin-chip">
          <AdminIcon name="filter" />
          {loadState === "ready" ? `${items.length} queued` : "—"}
        </span>
      </div>
      <div className="admin-review-list admin-row-list">
        {loadState === "loading" ? <p className="muted admin-empty-state">Loading queue…</p> : null}
        {loadState === "error" ? (
          <p className="muted admin-empty-state">This queue is unavailable.</p>
        ) : null}
        {loadState === "ready"
          ? items.map((item) => (
              <article className="admin-review-row admin-data-row" key={item.id}>
                <div>
                  <strong>{item.place.name}</strong>
                  <span>{item.place.houma || item.place.city || item.place.address}</span>
                  <span>
                    {"applicantRecorded" in item && !item.applicantRecorded
                      ? "Registrant not recorded · Place first submitted by "
                      : "Submitted by "}
                    {item.applicant.displayName} · @{item.applicant.username}
                  </span>
                  {"summary" in item && item.summary ? <p>{item.summary}</p> : null}
                  {item.place.images.length ? (
                    <div className="admin-review-photos">
                      {item.place.images.map((image) => (
                        <a key={image.id} href={image.imageUrl} target="_blank" rel="noreferrer">
                          <img
                            src={image.imageUrl}
                            alt={`${item.place.name} submitted photo`}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                        </a>
                      ))}
                    </div>
                  ) : null}
                  {"evidence" in item && item.evidence ? (
                    <p className="admin-review-evidence">{item.evidence}</p>
                  ) : null}
                </div>
                <div className="admin-review-actions" aria-busy={decisionsDisabled}>
                  <button
                    className="admin-primary-action"
                    type="button"
                    disabled={decisionsDisabled}
                    onClick={() => onDecision(item.id, "APPROVE")}
                  >
                    <AdminIcon name="check" />
                    {pendingId === item.id ? "Saving decision…" : "Approve"}
                  </button>
                  <button
                    className="admin-danger-action"
                    type="button"
                    disabled={decisionsDisabled}
                    onClick={() => onDecision(item.id, "REJECT")}
                  >
                    <AdminIcon name="clear" />
                    Reject
                  </button>
                </div>
              </article>
            ))
          : null}
        {loadState === "ready" && !items.length ? (
          <p className="muted admin-empty-state">Queue is clear.</p>
        ) : null}
      </div>
    </section>
  );
}

const QUEUE_COPY: Readonly<Record<QueueName, { eyebrow: string; title: string }>> = {
  places: { eyebrow: "PLACES", title: "Place submissions" },
  "place-ownership": { eyebrow: "OWNERSHIP", title: "Place ownership claims" },
  "gear-up": { eyebrow: "GEAR UP", title: "Gear Up store submissions" },
  pitch: { eyebrow: "PITCH", title: "Pitch business applications" },
};

export function ReviewQueues({
  queues,
  queueStates,
  visibleQueues,
  pendingDecision,
  onDecision,
}: {
  readonly queues: AdminQueues;
  readonly queueStates: AdminQueueStates;
  /** Queues to render, already limited to the current authority. */
  readonly visibleQueues: readonly QueueName[];
  readonly pendingDecision: { readonly queue: QueueName; readonly id: string } | null;
  readonly onDecision: (queue: QueueName, id: string, decision: "APPROVE" | "REJECT") => void;
}) {
  const decisionsDisabled = pendingDecision !== null;
  return (
    <>
      {visibleQueues.map((queue) => (
        <QueueSection
          key={queue}
          id={queue}
          eyebrow={QUEUE_COPY[queue].eyebrow}
          title={QUEUE_COPY[queue].title}
          items={queues[queue]}
          loadState={queueStates[queue]}
          pendingId={pendingDecision?.queue === queue ? pendingDecision.id : null}
          decisionsDisabled={decisionsDisabled}
          onDecision={(id, decision) => onDecision(queue, id, decision)}
        />
      ))}
    </>
  );
}
