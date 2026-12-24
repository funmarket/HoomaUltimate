import { useMemo, useRef, useState, type FormEvent } from "react";
import { useHoomaFrontend } from "@hooma/frontend/shell";
import { createPlatformAdminApi, type AdminIssueSummary } from "@hooma/frontend/admin";
import { AdminIcon } from "./AdminIcons";

type InboxLoadState = "loading" | "ready" | "error";

type IssueDisposition = "resolve" | "dismiss";

function AdminIssueDispositionControls({
  issue,
  onCompleted,
}: {
  readonly issue: AdminIssueSummary;
  readonly onCompleted: (issues: readonly AdminIssueSummary[], message: string) => void;
}) {
  const { transport } = useHoomaFrontend();
  const adminApi = useMemo(() => createPlatformAdminApi(transport), [transport]);
  const [disposition, setDisposition] = useState<IssueDisposition | null>(null);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const actionInFlight = useRef(false);

  function begin(nextDisposition: IssueDisposition) {
    if (actionInFlight.current) return;
    setDisposition(nextDisposition);
    setNote("");
    setError("");
  }

  function cancel() {
    if (actionInFlight.current) return;
    setDisposition(null);
    setNote("");
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disposition || actionInFlight.current) return;
    const reason = note.trim();
    if (!reason) {
      setError("A reason is required.");
      return;
    }

    actionInFlight.current = true;
    setPending(true);
    setError("");
    try {
      if (disposition === "resolve") {
        await adminApi.resolveIssue(issue.id, { note: reason });
      } else {
        await adminApi.dismissIssue(issue.id, { note: reason });
      }
      const refreshedIssues = await adminApi.issues();
      onCompleted(
        refreshedIssues,
        `Admin issue ${disposition === "resolve" ? "resolved" : "dismissed"} and audited.`,
      );
      setDisposition(null);
      setNote("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update admin issue");
    } finally {
      actionInFlight.current = false;
      setPending(false);
    }
  }

  return (
    <div>
      {error ? <p className="error">{error}</p> : null}
      {disposition ? (
        <form className="admin-manager-form" noValidate onSubmit={(event) => void submit(event)}>
          <label>
            <span>Reason for {disposition === "resolve" ? "resolving" : "dismissing"} issue</span>
            <textarea
              aria-label={`Reason for ${
                disposition === "resolve" ? "resolving" : "dismissing"
              } issue`}
              value={note}
              maxLength={1000}
              rows={3}
              required
              disabled={pending}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <button className="admin-primary-action" type="submit" disabled={pending}>
            <AdminIcon name="check" />
            {pending ? "Saving…" : `Confirm ${disposition === "resolve" ? "resolve" : "dismiss"}`}
          </button>
          <button className="admin-ghost-action" type="button" disabled={pending} onClick={cancel}>
            <AdminIcon name="clear" />
            Cancel
          </button>
        </form>
      ) : (
        <div className="admin-manager-form">
          <button
            className="admin-primary-action"
            type="button"
            disabled={pending}
            onClick={() => begin("resolve")}
          >
            <AdminIcon name="check" />
            Resolve
          </button>
          <button
            className="admin-ghost-action"
            type="button"
            disabled={pending}
            onClick={() => begin("dismiss")}
          >
            <AdminIcon name="clear" />
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Operational admin issues. Issue state is owned by the Control Room so the launcher count and
 * this list never disagree after a resolve or dismiss.
 */
export function AdminActionInbox({
  issues,
  loadState,
  canManageIssues,
  onIssuesChange,
  onRetry,
}: {
  readonly issues: readonly AdminIssueSummary[];
  readonly loadState: InboxLoadState;
  readonly canManageIssues: boolean;
  readonly onIssuesChange: (issues: readonly AdminIssueSummary[]) => void;
  readonly onRetry?: () => void;
}) {
  const [issueMessage, setIssueMessage] = useState("");

  return (
    <section className="admin-panel admin-action-inbox" id="admin-action-inbox">
      <div className="section-heading">
        <div>
          <p className="eyebrow">OPERATIONAL ISSUES</p>
          <h2>Admin Action Inbox</h2>
        </div>
        <span className="admin-chip">{loadState === "ready" ? `${issues.length} open` : "—"}</span>
      </div>
      {!canManageIssues ? (
        <p className="muted">Read-only: resolving issues needs the Admin Issues permission.</p>
      ) : null}
      {issueMessage ? <p className="status">{issueMessage}</p> : null}
      {loadState === "loading" ? <p className="muted">Loading admin issues…</p> : null}
      {loadState === "error" ? (
        <div className="admin-empty-state">
          <p className="muted">Admin issues are unavailable.</p>
          {onRetry ? (
            <button className="admin-ghost-action" type="button" onClick={onRetry}>
              <AdminIcon name="retry" />
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
      {loadState === "ready" && !issues.length ? (
        <p className="muted admin-empty-state">No operational admin issues require attention.</p>
      ) : null}
      {loadState === "ready" && issues.length ? (
        <div className="admin-audit-list admin-row-list">
          {issues.map((issue) => (
            <article className="admin-data-row" key={issue.id}>
              <strong>{issue.title}</strong>
              <span>
                {issue.summary} ·{" "}
                {`${issue.occurrenceCount} ${
                  issue.occurrenceCount === 1 ? "occurrence" : "occurrences"
                }`}
              </span>
              <time dateTime={issue.updatedAt}>{new Date(issue.updatedAt).toLocaleString()}</time>
              {canManageIssues ? (
                <AdminIssueDispositionControls
                  issue={issue}
                  onCompleted={(nextIssues, message) => {
                    onIssuesChange(nextIssues);
                    setIssueMessage(message);
                  }}
                />
              ) : null}
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}
