import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { PlatformManagerCapability } from "@hooma/contracts/platform-admin";
import { AdminIcon } from "./AdminIcons";
import { controlRoomPath } from "./controlRoomTools";

/** Router state carried by every in-Control-Room link, so Back can return to the real previous screen. */
export const CONTROL_ROOM_LINK_STATE = { controlRoomBack: true } as const;

function capabilityLabel(capability: PlatformManagerCapability): string {
  if (capability === "REVIEW_PITCH_APPLICATIONS") return "Pitch Review";
  if (capability === "MANAGE_ADMIN_ISSUES") return "Admin Issues";
  if (capability === "MANAGE_USERS") return "User Security";
  return "Audit";
}

export function authorityLabel(
  isPlatformOwner: boolean,
  managerCapabilities: readonly PlatformManagerCapability[],
): string {
  if (isPlatformOwner) return "Owner authority";
  return managerCapabilities.map(capabilityLabel).join(" · ") || "No delegated permissions";
}

/**
 * Frame shared by the launcher and every workspace: one content lane, one feedback area.
 * Navigation between tools happens through real `/admin/...` routes, not anchors in one sheet.
 */
export function ControlRoomShell({
  message,
  error,
  children,
}: {
  readonly message: string;
  readonly error: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="admin-control-room admin-workbench">
      <div className="hooma-lane--content admin-control-room-lane">
        {message || error ? (
          <div className="admin-feedback" role="status" aria-live="polite">
            {message ? <p className="admin-chip admin-chip-success">{message}</p> : null}
            {error ? <p className="admin-chip admin-chip-danger">{error}</p> : null}
          </div>
        ) : null}
        {children}
      </div>
    </section>
  );
}

/**
 * Back returns to the screen the admin came from when that screen was inside the Control Room
 * (browser and Telegram BackButton behave the same way); a directly opened workspace falls back
 * to its parent without adding a history entry.
 */
export function useControlRoomBack(parentPath: string): () => void {
  const navigate = useNavigate();
  const location = useLocation();
  const cameFromControlRoom = Boolean(
    (location.state as { controlRoomBack?: boolean } | null)?.controlRoomBack,
  );
  return () => {
    if (cameFromControlRoom) navigate(-1);
    else navigate(controlRoomPath(parentPath), { replace: true });
  };
}

export function ControlRoomWorkspace({
  title,
  parentPath = "",
  backLabel = "Control Room",
  actions,
  children,
}: {
  readonly title: string;
  /** Path relative to `/admin` that Back falls back to. */
  readonly parentPath?: string;
  readonly backLabel?: string;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}) {
  const goBack = useControlRoomBack(parentPath);
  return (
    <div className="admin-workspace-screen">
      <header className="admin-workspace-header">
        <button className="admin-back-action" type="button" onClick={goBack}>
          <AdminIcon name="back" />
          <span>{backLabel}</span>
        </button>
        <div className="admin-workspace-title">
          <h1>{title}</h1>
          {actions}
        </div>
      </header>
      <div className="admin-workspace">{children}</div>
    </div>
  );
}
