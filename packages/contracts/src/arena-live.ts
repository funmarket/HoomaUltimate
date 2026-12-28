import { z } from "zod";
import { arenaAthleteSchema, arenaChallengeRuleSetSchema, arenaTitleSchema } from "./arena.js";
import { arenaResultResolutionSchema } from "./arena-result.js";
import { arenaSideSchema, arenaTallySchema } from "./arena-vote.js";

const MINUTE = 60_000;
/** How long before the agreed time an athlete can say they are live. */
export const ARENA_LIVE_EARLY_MS = 30 * MINUTE;
/** How long after it they can still come; after that they lose. */
export const ARENA_NO_SHOW_MS = 30 * MINUTE;
/** This many members reporting one video, name or post hide it. */
export const ARENA_REPORTS_TO_HIDE = 3;

export const arenaStreamProviderSchema = z.enum(["YOUTUBE", "TWITCH", "KICK"]);
export type ArenaStreamProvider = z.infer<typeof arenaStreamProviderSchema>;
export type ArenaStreamLink = { readonly provider: ArenaStreamProvider; readonly ref: string };

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL = /^[a-z0-9_]{4,25}$/;
/** Twitch addresses that look like a channel and are not one. */
const NOT_CHANNELS = new Set(["videos", "directory", "downloads", "settings", "subscriptions"]);

const KICK_CHANNEL = /^[a-z0-9_-]{3,25}$/;
const NOT_KICK_CHANNELS = new Set(["browse", "categories", "search", "following", "settings"]);

/** One YouTube video, or one Twitch or Kick channel; anything else is not a stream HOOMA can frame. */
export function parseStreamLink(value: string): ArenaStreamLink | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/^(www|m)\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  if (host === "twitch.tv") {
    const channel = parts[0]?.toLowerCase() ?? "";
    if (parts.length !== 1 || !CHANNEL.test(channel) || NOT_CHANNELS.has(channel)) return null;
    return { provider: "TWITCH", ref: channel };
  }
  if (host === "kick.com") {
    const channel = parts[0]?.toLowerCase() ?? "";
    if (parts.length !== 1 || !KICK_CHANNEL.test(channel) || NOT_KICK_CHANNELS.has(channel))
      return null;
    return { provider: "KICK", ref: channel };
  }
  let id: string | null | undefined;
  if (host === "youtu.be" && parts.length === 1) id = parts[0];
  if (host === "youtube.com") {
    if (parts.length === 1 && parts[0] === "watch") id = url.searchParams.get("v");
    if (parts.length === 2 && (parts[0] === "live" || parts[0] === "shorts")) id = parts[1];
  }
  return id && VIDEO_ID.test(id) ? { provider: "YOUTUBE", ref: id } : null;
}

/** The address a stored stream came from, so a second athlete can name the same one. */
export function streamLinkAddress({ provider, ref }: ArenaStreamLink): string {
  if (provider === "YOUTUBE") return `https://youtu.be/${ref}`;
  return provider === "TWITCH" ? `https://www.twitch.tv/${ref}` : `https://kick.com/${ref}`;
}

/** Whose video a member reports. */
export const arenaStreamReportSchema = z.object({ role: arenaSideSchema }).strict();

export const arenaStreamUpdateSchema = z.object({ link: z.string().max(300) }).strict();

const role = arenaSideSchema;
const stream = z
  .object({ provider: arenaStreamProviderSchema, ref: z.string().min(1).max(64) })
  .strict();

/** A participant's own link, seen by them alone until they say they are live. */
export const arenaOwnStreamSchema = z
  .object({
    viewerRole: role,
    stream: stream
      .extend({
        liveAt: z.string().datetime().nullable(),
        finishedAt: z.string().datetime().nullable(),
      })
      .nullable(),
  })
  .strict();

/** What anyone may watch: a public challenge the crowd decides. Never the place. */
export const arenaLiveChallengeSchema = z
  .object({
    id: z.string().min(1),
    ruleSet: arenaChallengeRuleSetSchema,
    amount: z.number().int().positive().nullable(),
    title: arenaTitleSchema,
    winRule: z.string().nullable().default(null),
    rules: z.array(z.string()).default([]),
    challenger: arenaAthleteSchema.omit({ sports: true }),
    challenged: arenaAthleteSchema.omit({ sports: true }),
    startsAt: z.string().datetime(),
    streams: z.array(stream.extend({ role, liveAt: z.string().datetime() })).max(2),
    /** Athletes whose video members reported until it was hidden. */
    hiddenStreams: z.array(role).max(2),
    /** Null until both athletes are live. */
    vote: z
      .object({
        /** How many voted. For whom stays unknown until it is over. */
        total: z.number().int().nonnegative(),
        closesAt: z.string().datetime(),
        open: z.boolean(),
        tally: arenaTallySchema.nullable(),
      })
      .strict()
      .nullable(),
    resolution: arenaResultResolutionSchema.nullable(),
    winner: role.nullable(),
  })
  .strict();

const athlete = arenaAthleteSchema.omit({ sports: true });

/** Public challenges somebody is live on right now. */
export const arenaLiveListSchema = z
  .object({
    items: z.array(
      z
        .object({
          id: z.string().min(1),
          ruleSet: arenaChallengeRuleSetSchema,
          amount: z.number().int().positive().nullable(),
          title: arenaTitleSchema,
          winRule: z.string().nullable().default(null),
          rules: z.array(z.string()).default([]),
          challenger: athlete,
          challenged: athlete,
          voting: z.boolean(),
        })
        .strict(),
    ),
  })
  .strict();
export type ArenaLiveList = z.infer<typeof arenaLiveListSchema>;

export type ArenaOwnStream = z.infer<typeof arenaOwnStreamSchema>;
export type ArenaLiveChallenge = z.infer<typeof arenaLiveChallengeSchema>;
