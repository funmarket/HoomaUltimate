import { Link } from "react-router-dom";
import { AdminIcon } from "./AdminIcons";
import { CONTROL_ROOM_LINK_STATE } from "./ControlRoomShell";
import { controlRoomPath, type ControlRoomTool, type ControlRoomToolId } from "./controlRoomTools";

export type AttentionLoadState = "loading" | "ready" | "error";

export interface AttentionItem {
  readonly label: string;
  readonly count: number | null;
  readonly state: AttentionLoadState;
  /** Destination relative to `/admin`: the exact queue, not the launcher. */
  readonly path: string;
  readonly toolId: ControlRoomToolId;
}

function pendingCount(item: AttentionItem): number | null {
  return item.state === "ready" && item.count !== null ? item.count : null;
}

/** A tool shows a status only when it helps decide where to tap. */
function toolStatus(
  tool: ControlRoomTool,
  items: readonly AttentionItem[],
): { readonly text: string; readonly tone: "open" | "muted" | "error" } | null {
  const related = items.filter((item) => item.toolId === tool.id);
  if (!related.length) return null;
  if (related.some((item) => item.state === "error")) {
    return { text: "Count unavailable", tone: "error" };
  }
  if (related.some((item) => item.state === "loading")) return { text: "Checking…", tone: "muted" };
  const total = related.reduce((sum, item) => sum + (pendingCount(item) ?? 0), 0);
  return total ? { text: `${total} waiting`, tone: "open" } : { text: "Clear", tone: "muted" };
}

export function ControlRoomHome({
  roleLabel,
  authority,
  tools,
  attentionItems,
}: {
  readonly roleLabel: string;
  readonly authority: string;
  readonly tools: readonly ControlRoomTool[];
  readonly attentionItems: readonly AttentionItem[];
}) {
  const open = attentionItems.filter((item) => (pendingCount(item) ?? 0) > 0);
  const unavailable = attentionItems.filter((item) => item.state === "error");
  const checking = attentionItems.some((item) => item.state === "loading");

  return (
    <div className="admin-home">
      <header className="admin-home-header">
        <p className="eyebrow">{roleLabel}</p>
        <h1>Platform Control Room</h1>
        <p className="admin-chip admin-chip-success">
          <AdminIcon name="check" />
          {authority}
        </p>
      </header>

      {attentionItems.length ? (
        <section className="admin-attention" aria-labelledby="admin-attention-title">
          <h2 id="admin-attention-title">Needs attention</h2>
          {open.length || unavailable.length ? (
            <ul className="admin-attention-list">
              {open.map((item) => (
                <li key={item.path}>
                  <Link
                    className="admin-attention-row"
                    to={controlRoomPath(item.path)}
                    state={CONTROL_ROOM_LINK_STATE}
                  >
                    <AdminIcon name="warning" />
                    <span>{item.label}</span>
                    <strong>{item.count}</strong>
                  </Link>
                </li>
              ))}
              {unavailable.map((item) => (
                <li key={item.path}>
                  <Link
                    className="admin-attention-row admin-attention-row-error"
                    to={controlRoomPath(item.path)}
                    state={CONTROL_ROOM_LINK_STATE}
                  >
                    <AdminIcon name="retry" />
                    <span>{item.label}</span>
                    <small>Unavailable</small>
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          {!open.length && !unavailable.length ? (
            <p className="admin-attention-clear">
              {checking ? "Checking queues…" : "Nothing is waiting. All queues are clear."}
            </p>
          ) : null}
          {(open.length || unavailable.length) && checking ? (
            <p className="muted">Still checking other queues…</p>
          ) : null}
        </section>
      ) : null}

      <section className="admin-tools" aria-labelledby="admin-tools-title">
        <h2 className="admin-tools-title" id="admin-tools-title">
          Tools
        </h2>
        <ul className="admin-tool-grid">
          {tools.map((tool) => {
            const status = toolStatus(tool, attentionItems);
            return (
              <li key={tool.id}>
                <Link
                  className="admin-tool-card"
                  to={controlRoomPath(tool.path)}
                  state={CONTROL_ROOM_LINK_STATE}
                >
                  <span className="admin-tool-icon">
                    <AdminIcon name={tool.icon} />
                  </span>
                  <strong>{tool.label}</strong>
                  <small>{tool.hint}</small>
                  {status ? (
                    <span className={`admin-tool-status admin-tool-status-${status.tone}`}>
                      {status.text}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
