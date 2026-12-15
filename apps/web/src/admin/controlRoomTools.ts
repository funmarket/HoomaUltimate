import type { PlatformManagerCapability } from "@hooma/contracts/platform-admin";
import type { AdminIconName } from "./AdminIcons";

/**
 * The one Control Room navigation model. The launcher, the workspace routes and the legacy
 * section anchors all derive from this list, so a destination exists exactly when the current
 * authority can open it. The server still authorizes every read and write; this only decides
 * which existing tools are offered.
 */
export type ControlRoomToolId =
  | "inbox"
  | "reviews"
  | "people"
  | "disputes"
  | "communities"
  | "banners"
  | "access"
  | "audit"
  | "driver-safety";

export type ReviewQueueId = "places" | "place-ownership" | "gear-up" | "pitch";

export interface ControlRoomAuthority {
  readonly isPlatformOwner: boolean;
  readonly managerCapabilities: readonly PlatformManagerCapability[];
}

export interface ControlRoomTool {
  readonly id: ControlRoomToolId;
  /** Path relative to `/admin`. */
  readonly path: string;
  readonly label: string;
  readonly hint: string;
  readonly icon: AdminIconName;
}

export const CONTROL_ROOM_BASE = "/admin";

export function controlRoomPath(path = ""): string {
  return path ? `${CONTROL_ROOM_BASE}/${path}` : CONTROL_ROOM_BASE;
}

function allows(authority: ControlRoomAuthority, capability: PlatformManagerCapability): boolean {
  return authority.isPlatformOwner || authority.managerCapabilities.includes(capability);
}

export function reviewQueuesFor(authority: ControlRoomAuthority): readonly ReviewQueueId[] {
  return [
    ...(authority.isPlatformOwner ? (["places", "place-ownership", "gear-up"] as const) : []),
    ...(allows(authority, "REVIEW_PITCH_APPLICATIONS") ? (["pitch"] as const) : []),
  ];
}

export const REVIEW_QUEUE_LABELS: Readonly<Record<ReviewQueueId, string>> = {
  places: "Places",
  "place-ownership": "Ownership",
  "gear-up": "Gear Up",
  pitch: "Pitch",
};

/** Needs-attention wording for each queue's pending work. */
export const REVIEW_QUEUE_ATTENTION_LABELS: Readonly<Record<ReviewQueueId, string>> = {
  places: "Place reviews",
  "place-ownership": "Ownership claims",
  "gear-up": "Gear Up stores",
  pitch: "Pitch reviews",
};

export function controlRoomToolsFor(authority: ControlRoomAuthority): readonly ControlRoomTool[] {
  const owner = authority.isPlatformOwner;
  const tools: ControlRoomTool[] = [];
  if (allows(authority, "MANAGE_ADMIN_ISSUES") || allows(authority, "VIEW_AUDIT")) {
    tools.push({
      id: "inbox",
      path: "inbox",
      label: "Action inbox",
      hint: "Operational issues",
      icon: "inbox",
    });
  }
  const queues = reviewQueuesFor(authority);
  if (queues.length) {
    tools.push({
      id: "reviews",
      path: "reviews",
      label: "Reviews",
      hint: queues.map((queue) => REVIEW_QUEUE_LABELS[queue]).join(" · "),
      icon: "review",
    });
  }
  if (allows(authority, "MANAGE_USERS")) {
    tools.push({
      id: "people",
      path: "people",
      label: "People",
      hint: "Search, sanctions, sessions",
      icon: "people",
    });
  }
  if (owner) {
    tools.push(
      {
        id: "driver-safety",
        path: "rides/driver-card",
        label: "Ride safety & Driver Cards",
        hint: "Private reports and display review",
        icon: "moderation",
      },
      {
        id: "disputes",
        path: "disputes",
        label: "Player disputes",
        hint: "EA FC match evidence",
        icon: "gamepad",
      },
      {
        id: "communities",
        path: "communities",
        label: "Communities & Teams",
        hint: "Open HOOMA or Team settings",
        icon: "communities",
      },
      {
        id: "banners",
        path: "banners",
        label: "Page Banners",
        hint: "Placements and slides",
        icon: "image",
      },
      {
        id: "access",
        path: "access",
        label: "Access",
        hint: "App Manager permissions",
        icon: "access",
      },
    );
  }
  if (allows(authority, "VIEW_AUDIT")) {
    tools.push({
      id: "audit",
      path: "audit",
      label: "Audit",
      hint: "Totals and audit archive",
      icon: "archive",
    });
  }
  return tools;
}

/**
 * Section anchors the single-sheet Control Room used to expose. A saved or shared
 * `/admin#section` link opens the matching workspace instead of an empty launcher.
 */
export const LEGACY_SECTION_PATHS: Readonly<Record<string, string>> = {
  "#control-room-overview": "",
  "#needs-attention": "",
  "#admin-action-inbox": "inbox",
  "#places": "reviews/places",
  "#place-ownership": "reviews/place-ownership",
  "#gear-up": "reviews/gear-up",
  "#pitch": "reviews/pitch",
  "#user-security": "people",
  "#gamers": "disputes",
  "#communities": "communities",
  "#teams": "communities",
  "#page-banners": "banners",
  "#access-managers": "access",
  "#audit-archive": "audit",
};
