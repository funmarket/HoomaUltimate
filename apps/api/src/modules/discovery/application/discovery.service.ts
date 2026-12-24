import {
  homeNowRailFor,
  homeNowRailOrder,
  type DiscoveryNowItem,
  type DiscoveryNowResponse,
} from "@hooma/contracts/discovery";
import {
  DISCOVERY_GAMER_ACTIVE_HOURS,
  DISCOVERY_JUST_STARTED_MINUTES,
  DISCOVERY_LOOKAHEAD_HOURS,
  DISCOVERY_REFRESH_SECONDS,
  classifyTimedActivity,
  compareUrgency,
} from "../domain/discovery-policy.js";
import type { DiscoveryRecord, DiscoveryRepository } from "./discovery.repository.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export interface HomeNowSources {
  read(
    now: Date,
    viewerUserId?: string,
  ): Promise<{
    readonly items: readonly DiscoveryNowItem[];
    readonly partial: boolean;
  }>;
}

export class DiscoveryService {
  constructor(
    private readonly repository: DiscoveryRepository,
    private readonly homeSources?: HomeNowSources,
  ) {}

  async now(
    now = new Date(),
    limit = 30,
    focusCommunityId?: string,
    order: "default" | "soonest" = "default",
    viewerUserId?: string,
    layout?: "sections",
  ): Promise<DiscoveryNowResponse> {
    const safeLimit = Math.max(1, Math.min(limit, 50));
    const [core, extras] = await Promise.allSettled([
      this.repository.listCurrent({
        now,
        lookaheadUntil: new Date(now.getTime() + DISCOVERY_LOOKAHEAD_HOURS * HOUR),
        justStartedSince: new Date(now.getTime() - DISCOVERY_JUST_STARTED_MINUTES * MINUTE),
        gamerActiveSince: new Date(now.getTime() - DISCOVERY_GAMER_ACTIVE_HOURS * HOUR),
        limit: safeLimit * 3,
        ...(layout === "sections" ? { separateEventTypes: true } : {}),
      }),
      order === "soonest" ? this.homeSources?.read(now, viewerUserId) : undefined,
    ]);
    if (core.status === "rejected" && (extras.status === "rejected" || !extras.value))
      throw core.reason;

    const records = core.status === "fulfilled" ? core.value : [];
    const merged = new Map<string, DiscoveryNowItem>();
    const itemsFromOwners = [
      ...records
        .map((record) => projectRecord(record, now))
        .filter((item): item is DiscoveryNowItem => item !== null),
      ...(extras.status === "fulfilled" ? (extras.value?.items ?? []) : []),
    ];
    for (const item of itemsFromOwners) {
      if (item.displayUntil && Date.parse(item.displayUntil) <= now.getTime()) continue;
      const key = `${item.activityType}:${item.sourceId}`;
      const existing = merged.get(key);
      const coverUrl = item.coverUrl ?? existing?.coverUrl;
      merged.set(key, {
        ...existing,
        ...item,
        id: existing?.id ?? item.id,
        ...(existing?.publicVenue?.point && !item.publicVenue?.point
          ? { publicVenue: existing.publicVenue }
          : {}),
        ...(coverUrl !== undefined ? { coverUrl } : {}),
      });
    }
    const ordered = [...merged.values()].sort((a, b) =>
      order === "soonest" ? compareNextAction(a, b, now) : compareItems(a, b, focusCommunityId),
    );
    const items =
      layout === "sections"
        ? homeNowRailOrder.flatMap((rail) =>
            ordered
              .filter((item) => homeNowRailFor(item.activityType) === rail)
              .slice(0, safeLimit),
          )
        : ordered.slice(0, safeLimit);
    const partial =
      core.status === "rejected" || extras.status === "rejected" || extras.value?.partial === true;

    return {
      generatedAt: now.toISOString(),
      refreshAfterSeconds: DISCOVERY_REFRESH_SECONDS,
      items,
      ...(partial ? { partial } : {}),
    };
  }
}

function projectRecord(record: DiscoveryRecord, now: Date): DiscoveryNowItem | null {
  if (record.kind === "EVENT") {
    if (record.type === "PLAY" && record.startsAt <= now) return null;
    const urgency = classifyTimedActivity(now, record.startsAt, record.endsAt);
    if (!urgency) return null;
    return {
      id: `events:${record.id}`,
      sourceDomain: "EVENTS",
      activityType: record.type === "PLAY" ? "PLAY_EVENT" : "WATCH_EVENT",
      sourceId: record.id,
      href: `/events/${encodeURIComponent(record.id)}`,
      title: record.title,
      summary: record.description,
      sourceLabel: record.type,
      urgency,
      startsAt: record.startsAt.toISOString(),
      endsAt: record.endsAt?.toISOString() ?? null,
      occurredAt: null,
      publicVenue: record.publicVenue ?? null,
      ...(record.coverUrl ? { coverUrl: record.coverUrl } : {}),
      timeZone: record.timeZone ?? null,
      displayUntil: (record.type === "PLAY"
        ? record.startsAt
        : timedDisplayUntil(record.startsAt, record.endsAt)
      ).toISOString(),
      context: record.context,
    };
  }

  if (record.kind === "TEAM_GAME") {
    const urgency = classifyTimedActivity(now, record.scheduledAt, record.endsAt);
    if (!urgency) return null;
    return {
      id: `teams:${record.id}`,
      sourceDomain: "TEAMS",
      activityType: "TEAM_GAME",
      sourceId: record.id,
      href: `/teams/${encodeURIComponent(record.homeTeamId)}`,
      title: `${record.homeTeamName} vs ${record.awayTeamName}`,
      summary: "Team match",
      sourceLabel: "TEAMS",
      urgency,
      startsAt: record.scheduledAt.toISOString(),
      endsAt: record.endsAt?.toISOString() ?? null,
      occurredAt: null,
      publicVenue: record.publicVenue ?? null,
      timeZone: record.timeZone ?? null,
      displayUntil: timedDisplayUntil(record.scheduledAt, record.endsAt).toISOString(),
      context: record.context,
    };
  }

  return {
    id: `gamers:${record.id}`,
    sourceDomain: "GAMERS",
    activityType: "GAMER_MATCH_READY",
    sourceId: record.id,
    href: `/gamers/games/${encodeURIComponent(record.gameSlug)}`,
    title: `${record.challengerName} vs ${record.challengedName}`,
    summary: `${record.gameName} · ${record.challengerHandle} vs ${record.challengedHandle}`,
    sourceLabel: "GAMERS",
    urgency: "ACTIVE",
    startsAt: null,
    endsAt: null,
    occurredAt: record.respondedAt.toISOString(),
    displayUntil: new Date(
      record.respondedAt.getTime() + DISCOVERY_GAMER_ACTIVE_HOURS * HOUR,
    ).toISOString(),
    context: {
      communityId: null,
      communityName: null,
      city: null,
      houma: null,
    },
  };
}

function timedDisplayUntil(start: Date, end: Date | null): Date {
  return end ?? new Date(start.getTime() + DISCOVERY_JUST_STARTED_MINUTES * MINUTE);
}

function compareItems(a: DiscoveryNowItem, b: DiscoveryNowItem, focusCommunityId?: string): number {
  if (focusCommunityId) {
    const aFocused = a.context.communityId === focusCommunityId;
    const bFocused = b.context.communityId === focusCommunityId;
    if (aFocused !== bFocused) return aFocused ? -1 : 1;
  }

  const urgency = compareUrgency(a.urgency, b.urgency);
  if (urgency !== 0) return urgency;
  const aTime = Date.parse(a.startsAt ?? a.occurredAt ?? "9999-12-31T00:00:00.000Z");
  const bTime = Date.parse(b.startsAt ?? b.occurredAt ?? "9999-12-31T00:00:00.000Z");
  if (aTime !== bTime) return aTime - bTime;
  return a.id.localeCompare(b.id);
}

/** Timed cards lead, ordered by the next start. Untimed activity is newest first. */
function compareNextAction(a: DiscoveryNowItem, b: DiscoveryNowItem, now: Date): number {
  if (a.startsAt && b.startsAt) {
    const aTime = Math.max(now.getTime(), Date.parse(a.startsAt));
    const bTime = Math.max(now.getTime(), Date.parse(b.startsAt));
    return aTime - bTime || compareUrgency(a.urgency, b.urgency) || a.id.localeCompare(b.id);
  }
  if (a.startsAt !== b.startsAt) return a.startsAt ? -1 : 1;
  return (
    (b.occurredAt ? Date.parse(b.occurredAt) : 0) - (a.occurredAt ? Date.parse(a.occurredAt) : 0) ||
    a.id.localeCompare(b.id)
  );
}
