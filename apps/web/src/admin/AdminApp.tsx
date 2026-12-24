import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  AdminUserSanctionActionInput,
  AdminUserSanctionEvent,
  AppManagerSummary,
  PlatformManagerCapability,
} from "@hooma/contracts/platform-admin";
import { Link, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import {
  createPlatformAdminApi,
  type AdminIssueSummary,
  type AdminUserDetail,
  type AdminUserSearchItem,
  type PlatformAuditEntry,
  type PlatformOverview,
} from "@hooma/frontend/admin";
import {
  useHoomaFrontend,
  type PublicCommunitySummary,
  type PublicTeamSummary,
} from "@hooma/frontend/shell";
import { createGamersApi } from "@hooma/frontend/entries/gamers";
import { AccessManagers, MANAGER_CAPABILITIES } from "./AccessManagers";
import { AdminActionInbox } from "./AdminActionInbox";
import { AdminIcon } from "./AdminIcons";
import { AdminSelect } from "./AdminSelect";
import { AuditArchive, PlatformSnapshot, type AuditArchiveFilters } from "./AuditArchive";
import { ControlRoomHome, type AttentionItem, type AttentionLoadState } from "./ControlRoomHome";
import { ControlRoomShell, ControlRoomWorkspace, authorityLabel } from "./ControlRoomShell";
import {
  LEGACY_SECTION_PATHS,
  REVIEW_QUEUE_ATTENTION_LABELS,
  REVIEW_QUEUE_LABELS,
  controlRoomPath,
  controlRoomToolsFor,
  reviewQueuesFor,
  type ControlRoomToolId,
  type ReviewQueueId,
} from "./controlRoomTools";
import { GamerDisputeConsole } from "./GamerDisputeConsole";
import { ManagedEntities } from "./ManagedEntities";
import { PageBannerManager, pageBannerPlacementLabel } from "./PageBannerManager";
import { GearUpSettingsPanel } from "./GearUpSettingsPanel";
import { RideDriverSafetyWorkspace } from "./RideDriverSafetyWorkspace";
import { ReviewQueues, type AdminQueueStates, type AdminQueues } from "./ReviewQueues";
import "./admin.css";

type QueueName = ReviewQueueId;
type LoadState = "loading" | "ready" | "error";

const EMPTY_AUDIT_FILTERS: AuditArchiveFilters = {
  actor: "",
  action: "",
  entityType: "",
  from: "",
  to: "",
};

const USER_SANCTION_ACTION_OPTIONS: ReadonlyArray<{
  readonly value: AdminUserSanctionActionInput;
  readonly label: string;
  readonly description: string;
}> = [
  {
    value: "YELLOW_CARD_WARNING",
    label: "Warn / yellow card",
    description: "Record a warning. The third yellow automatically becomes a red-card ban.",
  },
  {
    value: "TEMPORARY_BAN",
    label: "Temporary ban",
    description: "Block access until the chosen expiration time.",
  },
  {
    value: "READ_ONLY",
    label: "Read-only mode",
    description: "Allow reads while blocking member write actions until expiration.",
  },
  {
    value: "ACCOUNT_DISABLED",
    label: "Disable account",
    description: "Safe disable when hard deletion is not available.",
  },
];

function formatSanctionLabel(actionType: AdminUserSanctionEvent["actionType"]): string {
  if (actionType === "YELLOW_CARD_WARNING") return "Yellow card warning";
  if (actionType === "RED_CARD_BAN") return "Red card ban";
  if (actionType === "TEMPORARY_BAN") return "Temporary ban";
  if (actionType === "READ_ONLY") return "Read-only mode";
  return "Account disabled";
}

function AdminUsers({
  lastQuery,
  users,
  detail,
  loadState,
  isMutating,
  onSearch,
  onSelect,
  onRevokeSessions,
  onSanction,
  onClearSanction,
}: {
  readonly lastQuery: string;
  readonly users: readonly AdminUserSearchItem[];
  readonly detail: AdminUserDetail | null;
  readonly loadState: LoadState | null;
  readonly isMutating: boolean;
  readonly onSearch: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  readonly onSelect: (userId: string) => Promise<void>;
  readonly onRevokeSessions: (userId: string, note: string) => Promise<void>;
  readonly onSanction: (
    userId: string,
    input: { actionType: AdminUserSanctionActionInput; reason: string; expiresAt: string | null },
  ) => Promise<void>;
  readonly onClearSanction: (userId: string, sanctionId: string, reason: string) => Promise<void>;
}) {
  const [sessionRevokeReason, setSessionRevokeReason] = useState("");
  const [sanctionAction, setSanctionAction] =
    useState<AdminUserSanctionActionInput>("YELLOW_CARD_WARNING");
  const [sanctionReason, setSanctionReason] = useState("");
  const [sanctionExpiresAt, setSanctionExpiresAt] = useState("");
  const [clearReasons, setClearReasons] = useState<Record<string, string>>({});
  // Typed reasons belong to one account: reset them as soon as the target changes.
  const [formUserId, setFormUserId] = useState<string | null>(detail?.userId ?? null);
  if ((detail?.userId ?? null) !== formUserId) {
    setFormUserId(detail?.userId ?? null);
    setSessionRevokeReason("");
    setSanctionAction("YELLOW_CARD_WARNING");
    setSanctionReason("");
    setSanctionExpiresAt("");
    setClearReasons({});
  }
  const requiresExpiration = sanctionAction === "TEMPORARY_BAN" || sanctionAction === "READ_ONLY";

  async function submitSessionRevocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    await onRevokeSessions(detail.userId, sessionRevokeReason);
    setSessionRevokeReason("");
  }

  async function submitSanction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    await onSanction(detail.userId, {
      actionType: sanctionAction,
      reason: sanctionReason,
      expiresAt:
        requiresExpiration && sanctionExpiresAt ? new Date(sanctionExpiresAt).toISOString() : null,
    });
    setSanctionReason("");
    setSanctionExpiresAt("");
  }

  async function clearSanction(event: FormEvent<HTMLFormElement>, sanctionId: string) {
    event.preventDefault();
    if (!detail) return;
    await onClearSanction(detail.userId, sanctionId, clearReasons[sanctionId] ?? "");
    setClearReasons((current) => ({ ...current, [sanctionId]: "" }));
  }

  return (
    <section className="admin-panel admin-moderation-console" id="user-security">
      <div className="section-heading">
        <div>
          <p className="eyebrow">PEOPLE</p>
          <h2>User security administration</h2>
        </div>
        <span>{loadState === "ready" ? users.length : "—"}</span>
      </div>
      <p className="muted">
        Search safe Identity-owned account details, manage sanctions, and revoke active web
        sessions.
      </p>
      <form
        className="admin-filter-toolbar admin-user-search-toolbar"
        onSubmit={(event) => void onSearch(event)}
      >
        <input
          name="query"
          defaultValue={lastQuery}
          placeholder="Search username, email, Telegram ID, or user id"
          minLength={2}
          required
        />
        <button className="admin-primary-action" type="submit">
          <AdminIcon name="search" />
          Search users
        </button>
      </form>
      {loadState === null ? (
        <p className="muted">Search for a HOOMA user to review account security.</p>
      ) : null}
      {loadState === "loading" ? <p className="muted">Searching users…</p> : null}
      {loadState === "error" ? <p className="muted">User search is unavailable.</p> : null}
      {loadState === "ready" && !users.length ? <p className="muted">No users matched.</p> : null}
      <div className="admin-manager-list admin-row-list">
        {users.map((user) => (
          <article className="admin-data-row" key={user.userId}>
            <strong>{user.displayName}</strong>
            <span>@{user.username}</span>
            <small>
              {user.activeSessionCount} active session{user.activeSessionCount === 1 ? "" : "s"}
              {user.telegramUsername ? ` · Telegram @${user.telegramUsername}` : ""}
            </small>
            <button
              className="admin-ghost-action"
              type="button"
              onClick={() => void onSelect(user.userId)}
            >
              <AdminIcon name="moderation" />
              View user security
            </button>
          </article>
        ))}
      </div>
      {detail ? (
        <article className="admin-panel admin-user-detail-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">IDENTITY DETAIL</p>
              <h3>{detail.presentation.displayName}</h3>
            </div>
            <span className="admin-chip">
              <AdminIcon name="people" />
              {detail.security.activeSessionCount} active
            </span>
          </div>
          <p className="muted">Web login: {detail.identity.web?.loginUsername ?? "—"}</p>
          <p className="muted">Telegram: {detail.identity.telegram?.telegramUsername ?? "—"}</p>
          <div className="admin-sanction-status">
            <h4>Moderation status</h4>
            <div className="admin-sanction-badges">
              <span className="admin-sanction-badge yellow">
                <AdminIcon name="warning" />
                {detail.moderation.yellowCardCount} yellow card
                {detail.moderation.yellowCardCount === 1 ? "" : "s"}
              </span>
              {detail.moderation.isBanned ? (
                <span className="admin-sanction-badge red">
                  <AdminIcon name="redCard" />
                  Red card / banned until {detail.moderation.banExpiresAt ?? "cleared"}
                </span>
              ) : null}
              {detail.moderation.isReadOnly ? (
                <span className="admin-sanction-badge readonly">
                  <AdminIcon name="readOnly" />
                  Read-only until {detail.moderation.readOnlyExpiresAt ?? "cleared"}
                </span>
              ) : null}
              {detail.moderation.isDisabled ? (
                <span className="admin-sanction-badge disabled">
                  <AdminIcon name="disable" />
                  Account disabled
                </span>
              ) : null}
            </div>
            {!detail.moderation.activeSanctions.length ? (
              <p className="muted">No active sanctions.</p>
            ) : null}
          </div>
          <form className="admin-manager-form admin-sanction-card" onSubmit={submitSanction}>
            <h4>Apply user control</h4>
            <AdminSelect
              label="Action"
              value={sanctionAction}
              options={USER_SANCTION_ACTION_OPTIONS}
              placeholder="Choose a user control"
              disabled={isMutating}
              onChange={(value) => {
                if (value) setSanctionAction(value as AdminUserSanctionActionInput);
              }}
            />
            {requiresExpiration ? (
              <label>
                Ends at
                <input
                  type="datetime-local"
                  value={sanctionExpiresAt}
                  onChange={(event) => setSanctionExpiresAt(event.currentTarget.value)}
                  required
                  disabled={isMutating}
                />
              </label>
            ) : null}
            <label>
              Reason
              <textarea
                value={sanctionReason}
                rows={3}
                required
                disabled={isMutating}
                onChange={(event) => setSanctionReason(event.currentTarget.value)}
              />
            </label>
            <button
              className={`admin-primary-action admin-sanction-action-${sanctionAction.toLowerCase().replaceAll("_", "-")}`}
              type="submit"
              disabled={isMutating}
            >
              <AdminIcon
                name={
                  sanctionAction === "YELLOW_CARD_WARNING"
                    ? "warning"
                    : sanctionAction === "TEMPORARY_BAN"
                      ? "redCard"
                      : sanctionAction === "READ_ONLY"
                        ? "readOnly"
                        : "disable"
                }
              />
              {isMutating ? "Saving user control…" : "Apply user control"}
            </button>
          </form>
          <h4>Active sessions</h4>
          {detail.security.sessions.length ? (
            <ul>
              {detail.security.sessions.map((session) => (
                <li key={session.id}>
                  {session.isActive ? "Active" : "Inactive"} · last seen {session.lastSeenAt}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No web sessions recorded.</p>
          )}
          <form
            className="admin-manager-form admin-sanction-card"
            onSubmit={submitSessionRevocation}
          >
            <label>
              Reason for revoking active sessions
              <textarea
                value={sessionRevokeReason}
                rows={2}
                required
                disabled={isMutating || detail.security.activeSessionCount === 0}
                onChange={(event) => setSessionRevokeReason(event.currentTarget.value)}
              />
            </label>
            <button
              className="admin-danger-action"
              type="submit"
              disabled={isMutating || detail.security.activeSessionCount === 0}
            >
              <AdminIcon name="clear" />
              {isMutating ? "Revoking active sessions…" : "Revoke active sessions"}
            </button>
          </form>
          <div className="admin-sanction-history">
            <h4>Sanction history</h4>
            {detail.moderation.history.length ? (
              <ul>
                {detail.moderation.history.map((sanction) => (
                  <li key={sanction.id}>
                    <strong>{formatSanctionLabel(sanction.actionType)}</strong>
                    <p className="muted">
                      {sanction.createdAt} ·{" "}
                      {sanction.expiresAt ? `expires ${sanction.expiresAt}` : "no expiry"}
                      {sanction.clearedAt ? ` · cleared ${sanction.clearedAt}` : ""}
                    </p>
                    <p>{sanction.reason}</p>
                    {!sanction.clearedAt ? (
                      <form
                        className="admin-manager-form"
                        onSubmit={(event) => void clearSanction(event, sanction.id)}
                      >
                        <input
                          placeholder="Reason for clearing"
                          required
                          disabled={isMutating}
                          value={clearReasons[sanction.id] ?? ""}
                          onChange={(event) =>
                            setClearReasons((current) => ({
                              ...current,
                              [sanction.id]: event.currentTarget.value,
                            }))
                          }
                        />
                        <button className="admin-ghost-action" type="submit" disabled={isMutating}>
                          <AdminIcon name="clear" />
                          Clear sanction
                        </button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">No sanction history.</p>
            )}
          </div>
        </article>
      ) : null}
    </section>
  );
}

export function AdminApp() {
  const { api, transport } = useHoomaFrontend();
  const adminApi = useMemo(
    () => createPlatformAdminApi(transport, { onPageBannerMutation: api.pageBanners.invalidate }),
    [api, transport],
  );
  const [access, setAccess] = useState<{
    isPlatformOwner: boolean;
    managerCapabilities: readonly PlatformManagerCapability[];
  } | null>(null);
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [communities, setCommunities] = useState<PublicCommunitySummary[]>([]);
  const [teams, setTeams] = useState<PublicTeamSummary[]>([]);
  const [managers, setManagers] = useState<AppManagerSummary[]>([]);
  const [audit, setAudit] = useState<PlatformAuditEntry[]>([]);
  const [auditFilters, setAuditFilters] = useState<AuditArchiveFilters>(EMPTY_AUDIT_FILTERS);
  const [auditCursor, setAuditCursor] = useState<string | null>(null);
  const [auditLoadingMore, setAuditLoadingMore] = useState(false);
  const [adminIssues, setAdminIssues] = useState<readonly AdminIssueSummary[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUserSearchItem[]>([]);
  const [selectedUser, setSelectedUser] = useState<AdminUserDetail | null>(null);
  // The latest-started detail read for the account still selected is the only one allowed to apply.
  const userSelection = useRef<{ userId: string | null; sequence: number }>({
    userId: null,
    sequence: 0,
  });
  const [userSearchState, setUserSearchState] = useState<LoadState | null>(null);
  const [userQuery, setUserQuery] = useState("");
  const [userActionSaving, setUserActionSaving] = useState(false);
  const [queues, setQueues] = useState<AdminQueues>({
    places: [],
    "place-ownership": [],
    "gear-up": [],
    pitch: [],
  });
  const [accessState, setAccessState] = useState<LoadState>("loading");
  const [overviewState, setOverviewState] = useState<LoadState>("loading");
  const [auditState, setAuditState] = useState<LoadState>("loading");
  const [adminIssuesState, setAdminIssuesState] = useState<LoadState>("loading");
  const [managerState, setManagerState] = useState<LoadState>("loading");
  const [communitiesState, setCommunitiesState] = useState<LoadState>("loading");
  const [teamsState, setTeamsState] = useState<LoadState>("loading");
  const [queueStates, setQueueStates] = useState<AdminQueueStates>({
    places: "loading",
    "place-ownership": "loading",
    "gear-up": "loading",
    pitch: "loading",
  });
  const [gamerDisputeCount, setGamerDisputeCount] = useState<number | null>(null);
  const [gamerDisputeState, setGamerDisputeState] = useState<AttentionLoadState>("loading");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pendingDecision, setPendingDecision] = useState<{ queue: QueueName; id: string } | null>(
    null,
  );
  const [managerSaving, setManagerSaving] = useState(false);
  const decisionInFlight = useRef(false);
  const gamersApi = useMemo(() => createGamersApi(transport), [transport]);
  // Tool data that is not needed to decide where to tap loads when its workspace first opens;
  // later refreshes only touch modules that have actually been loaded.
  const loadedModules = useRef(new Set<"audit" | "managers" | "entities">());
  const location = useLocation();
  const managerSaveInFlight = useRef(false);

  function can(capability: PlatformManagerCapability): boolean {
    return Boolean(access?.isPlatformOwner || access?.managerCapabilities.includes(capability));
  }

  async function loadModule(setState: (state: LoadState) => void, task: () => Promise<void>) {
    setState("loading");
    try {
      await task();
      setState("ready");
    } catch {
      setState("error");
    }
  }

  function setQueueState(queue: QueueName, state: LoadState) {
    setQueueStates((current) => ({ ...current, [queue]: state }));
  }

  async function loadQueue(queue: QueueName) {
    await loadModule(
      (state) => setQueueState(queue, state),
      async () => {
        if (queue === "places") {
          const rows = await adminApi.placeQueue();
          setQueues((current) => ({ ...current, places: rows }));
        } else if (queue === "place-ownership") {
          const rows = await adminApi.placeOwnershipQueue();
          setQueues((current) => ({ ...current, "place-ownership": rows }));
        } else if (queue === "gear-up") {
          const rows = await adminApi.gearUpQueue();
          setQueues((current) => ({ ...current, "gear-up": rows }));
        } else {
          const rows = await adminApi.pitchQueue();
          setQueues((current) => ({ ...current, pitch: rows }));
        }
      },
    );
  }

  async function loadManagers() {
    await loadModule(setManagerState, async () => {
      setManagers(await adminApi.managers());
    });
  }

  async function loadOverview() {
    await loadModule(setOverviewState, async () => {
      setOverview(await adminApi.overview());
    });
  }

  async function loadAudit(filters: AuditArchiveFilters = auditFilters) {
    await loadModule(setAuditState, async () => {
      const page = await adminApi.audit({ ...filters, limit: 100 });
      setAudit([...page.items]);
      setAuditCursor(page.nextCursor);
    });
  }

  async function applyAuditFilters(filters: AuditArchiveFilters) {
    setAuditFilters(filters);
    setAudit([]);
    setAuditCursor(null);
    await loadAudit(filters);
  }

  async function retryAudit() {
    await loadAudit(auditFilters);
  }

  async function loadMoreAudit() {
    if (!auditCursor || auditLoadingMore) return;
    setAuditLoadingMore(true);
    setError("");
    try {
      const page = await adminApi.audit({ ...auditFilters, cursor: auditCursor, limit: 100 });
      setAudit((current) => [...current, ...page.items]);
      setAuditCursor(page.nextCursor);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load more audit entries");
    } finally {
      setAuditLoadingMore(false);
    }
  }

  async function loadAdminIssues() {
    await loadModule(setAdminIssuesState, async () => {
      setAdminIssues(await adminApi.issues());
    });
  }

  async function refreshAuditIfLoaded() {
    if (loadedModules.current.has("audit")) await Promise.all([loadOverview(), loadAudit()]);
  }

  async function loadGamerDisputeCount() {
    setGamerDisputeState("loading");
    try {
      const page = await gamersApi.adminDisputes();
      setGamerDisputeCount(page.items.length);
      setGamerDisputeState("ready");
    } catch {
      setGamerDisputeState("error");
    }
  }

  async function loadEntities() {
    await Promise.all([
      loadModule(setCommunitiesState, async () => {
        const page = await api.communities.publicList();
        setCommunities(page.items);
      }),
      loadModule(setTeamsState, async () => {
        const page = await api.teams.publicList({ limit: 100 });
        setTeams(page.items);
      }),
    ]);
  }

  function openModule(module: "audit" | "managers" | "entities") {
    if (loadedModules.current.has(module)) return;
    loadedModules.current.add(module);
    if (module === "audit") void Promise.all([loadOverview(), loadAudit()]);
    else if (module === "managers") void loadManagers();
    else void loadEntities();
  }

  async function readSelectedUserDetail(userId: string): Promise<AdminUserDetail | null> {
    // A readback for an account that is no longer selected must neither fetch nor supersede
    // the read of the account that is.
    if (userSelection.current.userId !== userId) return null;
    const sequence = ++userSelection.current.sequence;
    const detail = await adminApi.userDetail(userId);
    // Read the ref again: a search may have replaced the selection while the request was in flight.
    const current = userSelection.current;
    return current.sequence === sequence && current.userId === userId ? detail : null;
  }

  async function loadAdminUsers(query = "") {
    setUserQuery(query);
    setUserSearchState("loading");
    setError("");
    setMessage("");
    try {
      const rows = await adminApi.users(query);
      setAdminUsers(rows);
      userSelection.current.userId = null;
      userSelection.current.sequence += 1;
      setSelectedUser(null);
      setUserSearchState("ready");
    } catch (reason) {
      setUserSearchState("error");
      setError(reason instanceof Error ? reason.message : "Unable to load users");
    }
  }

  async function searchAdminUsers(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const query = String(data.get("query") ?? "").trim();
    if (query.length < 2) return;
    await loadAdminUsers(query);
  }

  async function selectAdminUser(userId: string) {
    setError("");
    // Never leave the previous account actionable while another one loads or fails to load.
    userSelection.current.userId = userId;
    setSelectedUser(null);
    try {
      const detail = await readSelectedUserDetail(userId);
      if (detail) setSelectedUser(detail);
    } catch (reason) {
      if (userSelection.current.userId === userId)
        setError(reason instanceof Error ? reason.message : "Unable to load user security detail");
    }
  }

  async function revokeAdminUserSessions(userId: string, note: string) {
    if (userActionSaving) return;
    setUserActionSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await adminApi.revokeUserSessions(userId, { note });
      setMessage(`${result.revokedSessionCount} active user session(s) revoked and audited.`);
      const refreshed = await readSelectedUserDetail(userId);
      if (refreshed) setSelectedUser(refreshed);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to revoke user sessions");
    } finally {
      setUserActionSaving(false);
    }
  }

  async function sanctionAdminUser(
    userId: string,
    input: { actionType: AdminUserSanctionActionInput; reason: string; expiresAt: string | null },
  ) {
    if (userActionSaving) return;
    setUserActionSaving(true);
    setError("");
    setMessage("");
    try {
      await adminApi.sanctionUser(userId, input);
      setMessage("User control saved and audited.");
      const refreshed = await readSelectedUserDetail(userId);
      if (refreshed) setSelectedUser(refreshed);
      await refreshAuditIfLoaded();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save user control");
    } finally {
      setUserActionSaving(false);
    }
  }

  async function clearAdminUserSanction(userId: string, sanctionId: string, reason: string) {
    if (userActionSaving) return;
    setUserActionSaving(true);
    setError("");
    setMessage("");
    try {
      await adminApi.clearUserSanction(userId, sanctionId, { reason });
      setMessage("User sanction cleared and audited.");
      const refreshed = await readSelectedUserDetail(userId);
      if (refreshed) setSelectedUser(refreshed);
      await refreshAuditIfLoaded();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to clear user sanction");
    } finally {
      setUserActionSaving(false);
    }
  }

  async function load() {
    setAccessState("loading");
    setError("");

    let currentAccess: {
      isPlatformOwner: boolean;
      managerCapabilities: readonly PlatformManagerCapability[];
    };
    try {
      currentAccess = await adminApi.access();
      setAccess(currentAccess);
      setAccessState("ready");
    } catch (reason) {
      setAccess(null);
      setAccessState("error");
      setError(reason instanceof Error ? reason.message : "Platform access check failed.");
      return;
    }

    if (!currentAccess.isPlatformOwner && currentAccess.managerCapabilities.length === 0) return;

    const tasks: Promise<void>[] = [];
    const allowed = (capability: PlatformManagerCapability) =>
      currentAccess.isPlatformOwner || currentAccess.managerCapabilities.includes(capability);

    // Initial entry loads only what the launcher needs to say where work is waiting: the
    // review queues, the operational issue list and the Player dispute count. Totals, audit,
    // App Managers, Communities/Teams, Page Banners and dispute proof images load when their
    // workspace opens.
    if (allowed("VIEW_AUDIT") || allowed("MANAGE_ADMIN_ISSUES")) {
      tasks.push(loadAdminIssues());
    }

    // User Security is a search-first lookup tool: MANAGE_USERS means the administrator may
    // search users, not that the Control Room should dump the newest accounts on open. The
    // Identity-owned endpoint still owns the query; the administrator starts it explicitly.

    if (currentAccess.isPlatformOwner) {
      tasks.push(
        loadQueue("places"),
        loadQueue("place-ownership"),
        loadQueue("gear-up"),
        loadGamerDisputeCount(),
      );
    }

    if (allowed("REVIEW_PITCH_APPLICATIONS")) {
      tasks.push(loadQueue("pitch"));
    }

    await Promise.all(tasks);
  }

  useEffect(() => {
    void load();
  }, [api, adminApi]);

  const workspace = location.pathname.replace(/^\/admin\/?/, "").split("/")[0] ?? "";

  // Feedback belongs to the tool that produced it; it never follows the admin to another one.
  useEffect(() => {
    setMessage("");
    setError("");
  }, [workspace]);

  useEffect(() => {
    if (!access) return;
    if (workspace === "audit" && can("VIEW_AUDIT")) openModule("audit");
    if (workspace === "access" && access.isPlatformOwner) openModule("managers");
    if (workspace === "communities" && access.isPlatformOwner) openModule("entities");
  }, [workspace, access]);

  async function decide(queue: QueueName, id: string, decision: "APPROVE" | "REJECT") {
    if (decisionInFlight.current) return;
    decisionInFlight.current = true;
    setPendingDecision({ queue, id });
    const note =
      window.prompt(`${decision === "APPROVE" ? "Approval" : "Rejection"} note (optional)`) ?? "";
    const input = { decision, note: note || null } as const;
    setError("");
    setMessage("");
    try {
      if (queue === "places") {
        await adminApi.decidePlace(id, input);
      } else if (queue === "place-ownership") {
        await adminApi.decidePlaceOwnership(id, input);
      } else if (queue === "gear-up") {
        await adminApi.decideGearUp(id, input);
      } else {
        const row = queues.pitch.find((item) => item.id === id);
        if (!row) throw new Error("Pitch review item is no longer available");
        await adminApi.decidePitch(row.target, id, input);
      }
      setMessage("Decision saved and audited.");
      const refreshes = [loadQueue(queue), refreshAuditIfLoaded()];
      if (can("VIEW_AUDIT") || can("MANAGE_ADMIN_ISSUES")) refreshes.push(loadAdminIssues());
      await Promise.all(refreshes);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save decision");
    } finally {
      decisionInFlight.current = false;
      setPendingDecision(null);
    }
  }

  async function appointManager(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (managerSaveInFlight.current) return;
    managerSaveInFlight.current = true;
    setManagerSaving(true);
    const form = event.currentTarget;
    const data = new FormData(form);
    const username = String(data.get("username") ?? "").trim();
    const capabilities = MANAGER_CAPABILITIES.filter((capability) => data.get(capability) === "on");
    setError("");
    setMessage("");
    try {
      await adminApi.setManager(username, capabilities);
      form.reset();
      setMessage(
        capabilities.length ? "App Manager permissions saved." : "App Manager permissions revoked.",
      );
      await Promise.all([loadManagers(), refreshAuditIfLoaded(), loadAdminIssues()]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update App Manager");
    } finally {
      managerSaveInFlight.current = false;
      setManagerSaving(false);
    }
  }

  if (!access) {
    return (
      <div className="hooma-lane--content">
        <section className="auth-card">
          <p className="eyebrow">PLATFORM CONTROL ROOM</p>
          <h2>{accessState === "error" ? "Unable to verify access" : "Loading access"}</h2>
          <p className={accessState === "error" ? "error" : "muted"}>
            {accessState === "error"
              ? error || "Platform access check failed."
              : "Checking authority…"}
          </p>
        </section>
      </div>
    );
  }

  if (!access.isPlatformOwner && access.managerCapabilities.length === 0) {
    return (
      <div className="hooma-lane--content">
        <section className="auth-card">
          <p className="eyebrow">PLATFORM CONTROL ROOM</p>
          <h2>Access required</h2>
          <p className="muted">This account has no App Manager permissions.</p>
        </section>
      </div>
    );
  }

  const canViewAudit = can("VIEW_AUDIT");
  const canManageAdminIssues = can("MANAGE_ADMIN_ISSUES");
  const tools = controlRoomToolsFor(access);
  const toolIds = new Set<ControlRoomToolId>(tools.map((tool) => tool.id));
  const reviewQueues = reviewQueuesFor(access);

  const attentionItems: AttentionItem[] = [];
  for (const queue of reviewQueues) {
    attentionItems.push({
      label: REVIEW_QUEUE_ATTENTION_LABELS[queue],
      count: queues[queue].length,
      state: queueStates[queue],
      path: `reviews/${queue}`,
      toolId: "reviews",
    });
  }
  if (toolIds.has("disputes")) {
    attentionItems.push({
      label: "Player disputes",
      count: gamerDisputeCount,
      state: gamerDisputeState,
      path: "disputes",
      toolId: "disputes",
    });
  }
  if (canManageAdminIssues) {
    attentionItems.push({
      label: "Admin issues",
      count: adminIssues.length,
      state: adminIssuesState,
      path: "inbox",
      toolId: "inbox",
    });
  }

  function legacyRedirect() {
    const target = LEGACY_SECTION_PATHS[location.hash];
    if (target === undefined) return null;
    const toolId = target.split("/")[0] as ControlRoomToolId;
    return <Navigate to={controlRoomPath(target && toolIds.has(toolId) ? target : "")} replace />;
  }

  return (
    <ControlRoomShell message={message} error={error}>
      <Routes>
        <Route
          index
          element={
            legacyRedirect() ?? (
              <ControlRoomHome
                roleLabel={access.isPlatformOwner ? "PLATFORM ADMIN" : "APP MANAGER"}
                authority={authorityLabel(access.isPlatformOwner, access.managerCapabilities)}
                tools={tools}
                attentionItems={attentionItems}
              />
            )
          }
        />

        {toolIds.has("driver-safety") ? (
          <Route
            path="rides/driver-card"
            element={
              <ControlRoomWorkspace title="Ride safety & Driver Cards">
                <RideDriverSafetyWorkspace />
              </ControlRoomWorkspace>
            }
          />
        ) : null}

        {toolIds.has("inbox") ? (
          <Route
            path="inbox"
            element={
              <ControlRoomWorkspace title="Action inbox">
                <AdminActionInbox
                  issues={adminIssues}
                  loadState={adminIssuesState}
                  canManageIssues={canManageAdminIssues}
                  onIssuesChange={setAdminIssues}
                  onRetry={() => void loadAdminIssues()}
                />
              </ControlRoomWorkspace>
            }
          />
        ) : null}

        {toolIds.has("reviews") ? (
          <>
            <Route
              path="reviews"
              element={
                <Navigate
                  to={controlRoomPath(
                    `reviews/${
                      reviewQueues.find((queue) => queues[queue].length > 0) ?? reviewQueues[0]
                    }`,
                  )}
                  state={location.state}
                  replace
                />
              }
            />
            <Route
              path="reviews/:queue"
              element={
                <ReviewsWorkspace
                  adminApi={adminApi}
                  available={reviewQueues}
                  queues={queues}
                  queueStates={queueStates}
                  pendingDecision={pendingDecision}
                  onDecision={(queue, id, decision) => void decide(queue, id, decision)}
                />
              }
            />
          </>
        ) : null}

        {toolIds.has("people") ? (
          <Route
            path="people"
            element={
              <ControlRoomWorkspace title="People">
                <AdminUsers
                  lastQuery={userQuery}
                  users={adminUsers}
                  detail={selectedUser}
                  loadState={userSearchState}
                  isMutating={userActionSaving}
                  onSearch={searchAdminUsers}
                  onSelect={selectAdminUser}
                  onRevokeSessions={revokeAdminUserSessions}
                  onSanction={sanctionAdminUser}
                  onClearSanction={clearAdminUserSanction}
                />
              </ControlRoomWorkspace>
            }
          />
        ) : null}

        {toolIds.has("disputes") ? (
          <Route
            path="disputes"
            element={
              <ControlRoomWorkspace title="Player disputes">
                <GamerDisputeConsole
                  onCountChange={setGamerDisputeCount}
                  onQueueStateChange={setGamerDisputeState}
                  onResolved={async () => {
                    await refreshAuditIfLoaded();
                    if (canViewAudit || canManageAdminIssues) await loadAdminIssues();
                  }}
                />
              </ControlRoomWorkspace>
            }
          />
        ) : null}

        {toolIds.has("communities") ? (
          <Route
            path="communities"
            element={
              <ControlRoomWorkspace title="Communities & Teams">
                <ManagedEntities
                  communities={communities}
                  teams={teams}
                  communitiesState={communitiesState}
                  teamsState={teamsState}
                />
              </ControlRoomWorkspace>
            }
          />
        ) : null}

        {toolIds.has("banners") ? (
          <Route path="banners/:placementId?" element={<BannersWorkspace adminApi={adminApi} />} />
        ) : null}

        {toolIds.has("access") ? (
          <Route
            path="access"
            element={
              <ControlRoomWorkspace title="Access">
                <AccessManagers
                  managers={managers}
                  loadState={managerState}
                  isSaving={managerSaving}
                  onSubmit={appointManager}
                />
              </ControlRoomWorkspace>
            }
          />
        ) : null}

        {toolIds.has("audit") ? (
          <Route
            path="audit"
            element={
              <ControlRoomWorkspace title="Audit">
                <PlatformSnapshot overview={overview} loadState={overviewState} />
                <AuditArchive
                  entries={audit}
                  loadState={auditState}
                  filters={auditFilters}
                  hasMore={Boolean(auditCursor)}
                  isLoadingMore={auditLoadingMore}
                  onFilterChange={(filters) => void applyAuditFilters(filters)}
                  onRetry={() => void retryAudit()}
                  onLoadMore={() => void loadMoreAudit()}
                />
              </ControlRoomWorkspace>
            }
          />
        ) : null}

        {/* Unknown or unauthorized destinations return to the launcher. */}
        <Route path="*" element={<Navigate to={controlRoomPath()} replace />} />
      </Routes>
    </ControlRoomShell>
  );
}

function ReviewsWorkspace({
  adminApi,
  available,
  queues,
  queueStates,
  pendingDecision,
  onDecision,
}: {
  readonly adminApi: ReturnType<typeof createPlatformAdminApi>;
  readonly available: readonly ReviewQueueId[];
  readonly queues: AdminQueues;
  readonly queueStates: AdminQueueStates;
  readonly pendingDecision: { readonly queue: ReviewQueueId; readonly id: string } | null;
  readonly onDecision: (queue: ReviewQueueId, id: string, decision: "APPROVE" | "REJECT") => void;
}) {
  const { queue } = useParams();
  const location = useLocation();
  const current = available.find((item) => item === queue);
  if (!current) return <Navigate to={controlRoomPath("reviews")} replace />;

  return (
    <ControlRoomWorkspace title="Reviews">
      {available.length > 1 ? (
        <nav className="admin-segmented" aria-label="Review queues">
          {available.map((item) => (
            <Link
              key={item}
              className="admin-segment"
              aria-current={item === current ? "page" : undefined}
              to={controlRoomPath(`reviews/${item}`)}
              // Switching queues replaces the entry, so Back still leaves Reviews in one step.
              state={location.state ?? undefined}
              replace
            >
              {REVIEW_QUEUE_LABELS[item]}
              <span>{queueStates[item] === "ready" ? queues[item].length : "—"}</span>
            </Link>
          ))}
        </nav>
      ) : null}
      <ReviewQueues
        queues={queues}
        queueStates={queueStates}
        visibleQueues={[current]}
        pendingDecision={pendingDecision}
        onDecision={onDecision}
      />
      {current === "gear-up" ? <GearUpSettingsPanel adminApi={adminApi} /> : null}
    </ControlRoomWorkspace>
  );
}

function BannersWorkspace({
  adminApi,
}: {
  readonly adminApi: ReturnType<typeof createPlatformAdminApi>;
}) {
  const { placementId = null } = useParams();
  return (
    <ControlRoomWorkspace
      title={placementId ? `${pageBannerPlacementLabel(placementId)} top banner` : "Page Banners"}
      parentPath={placementId ? "banners" : ""}
      backLabel={placementId ? "Page Banners" : "Control Room"}
    >
      <PageBannerManager adminApi={adminApi} placementId={placementId} />
    </ControlRoomWorkspace>
  );
}
