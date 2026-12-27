import { z } from "zod";
import { arenaAthleteSchema, arenaEnrollmentSchema } from "./arena.js";
import { ATHLETES_SPORTS, athletesSportSchema } from "./athletes.js";
import { countryCodeSchema } from "./countries.js";

export const ARENA_ATHLETE_LEVELS = [
  "BEGINNER",
  "RECREATIONAL",
  "COMPETITIVE",
  "PROFESSIONAL",
] as const;
export const ARENA_HIGHLIGHT_LIMIT = 4;
export const ARENA_HIGHLIGHT_TITLE_MAX = 60;
/** Below this age HOOMA never shows age, height, weight or city. */
export const ARENA_ADULT_AGE = 18;

export const ARENA_PASSPORT_PICTURE_TOPIC = "arena.passport.picture.reconcile";
/** The photo is kept large, a highlight cover small. */
export const arenaPassportPictureVariantSchema = z.enum(["master", "card"]);
export const arenaPassportPicturePayloadSchema = z.object({
  userId: z.string().min(1),
  mediaId: z.string().uuid(),
  variant: arenaPassportPictureVariantSchema,
});

const line = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);
const words = (count: number) =>
  z
    .array(z.string().trim().min(1).max(40))
    .max(count)
    .transform((values) => [...new Set(values)]);

const VIDEO_SITES = [
  "youtube.com",
  "youtu.be",
  "instagram.com",
  "tiktok.com",
  "facebook.com",
  "fb.watch",
];
export function isHighlightLink(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol, hostname, username, password, port } = new URL(value);
  return (
    protocol === "https:" &&
    !username &&
    !password &&
    !port &&
    VIDEO_SITES.some((site) => hostname === site || hostname.endsWith(`.${site}`))
  );
}
export const arenaHighlightCreateSchema = z.object({
  title: z.string().trim().min(1).max(ARENA_HIGHLIGHT_TITLE_MAX),
  link: z
    .string()
    .trim()
    .max(500)
    .refine(isHighlightLink, "Use a YouTube, Instagram, TikTok or Facebook link"),
});

/** Whole years between a birth date (YYYY-MM-DD) and a moment. */
export function ageOn(birthDate: string, now: Date): number {
  const [year = 0, month = 0, day = 0] = birthDate.split("-").map(Number);
  const before =
    now.getUTCMonth() + 1 < month || (now.getUTCMonth() + 1 === month && now.getUTCDate() < day);
  return now.getUTCFullYear() - year - (before ? 1 : 0);
}

/** What the athlete types. Name, username and sports are never typed here. */
export const arenaPassportFieldsSchema = z
  .object({
    city: line(80),
    country: countryCodeSchema.nullable(),
    sports: z
      .array(athletesSportSchema)
      .max(ATHLETES_SPORTS.length)
      .transform((values) => [...new Set(values)]),
    /** Everyone can open the Passport and find it under Athletes. */
    published: z.boolean(),
    /** The Gladiator card and the Passport open each other. Needs `published`. */
    cardLinked: z.boolean(),
    openToOpportunities: z.boolean(),
    club: line(80),
    level: z.enum(ARENA_ATHLETE_LEVELS).nullable(),
    disciplines: words(6),
    languages: words(8),
    bestResult: line(120),
    personalBests: z
      .array(z.object({ sport: athletesSportSchema, result: z.string().trim().min(1).max(80) }))
      .max(ATHLETES_SPORTS.length)
      .refine(
        (bests) => new Set(bests.map(({ sport }) => sport)).size === bests.length,
        "Give one personal best per sport",
      ),
    hobbies: words(8),
    hero: line(80),
    story: line(1000),
    birthDate: z.iso
      .date()
      .refine((date) => {
        const age = ageOn(date, new Date());
        return age >= 5 && age <= 120;
      }, "Check the birth date")
      .nullable(),
    heightCm: z.number().int().min(80).max(260).nullable(),
    weightKg: z.number().int().min(15).max(350).nullable(),
    showAge: z.boolean(),
    showMeasurements: z.boolean(),
  })
  .strict();
/** One part at a time: what is not sent stays as it was. */
export const arenaPassportUpdateSchema = arenaPassportFieldsSchema.partial();

/** The Passport as everyone sees it. It never holds the birth date. */
export const arenaPassportSchema = arenaAthleteSchema
  .extend(
    arenaPassportFieldsSchema.omit({
      birthDate: true,
      showAge: true,
      showMeasurements: true,
      published: true,
      cardLinked: true,
    }).shape,
  )
  .extend({
    /** The linked Gladiator card to open from here, with what the athlete plays in Arena. */
    card: arenaAthleteSchema.nullable(),
    age: z.number().int().nullable(),
    highlights: z.array(
      z
        .object({
          id: z.string().min(1),
          title: z.string().min(1),
          link: z.string().refine(isHighlightLink),
          coverUrl: z.string().min(1),
        })
        .strict(),
    ),
  })
  .strict();

/** The athlete's own: what others would see, and everything behind it. */
export const arenaOwnPassportSchema = z
  .object({
    enrollment: arenaEnrollmentSchema,
    passport: arenaPassportSchema,
    fields: arenaPassportFieldsSchema,
    /** A Passport photo stands in place of the profile photo. */
    ownPhoto: z.boolean(),
  })
  .strict();

export const arenaPassportListQuerySchema = z
  .object({
    sport: athletesSportSchema.optional(),
    country: countryCodeSchema.optional(),
    open: z.literal("true").optional(),
    q: z.string().trim().max(60).optional(),
    cursor: z.string().max(512).optional(),
  })
  .strict();
/** One row of the Athletes directory. */
export const arenaPassportRowSchema = arenaPassportSchema
  .pick({
    username: true,
    displayName: true,
    photoUrl: true,
    sports: true,
    disciplines: true,
    city: true,
    country: true,
    level: true,
    openToOpportunities: true,
  })
  .strict();
export const arenaPassportListSchema = z.object({
  items: z.array(arenaPassportRowSchema),
  nextCursor: z.string().min(1).max(512).nullable(),
});
/** Which of these members have a Passport that can be opened. */
export const arenaPublishedQuerySchema = z
  .object({
    usernames: z
      .string()
      .max(4000)
      .transform((value) => value.split(",").filter(Boolean))
      .pipe(z.array(z.string().max(64)).min(1).max(100)),
  })
  .strict();

export type ArenaPassportListQuery = z.infer<typeof arenaPassportListQuerySchema>;
export type ArenaPassportRow = z.infer<typeof arenaPassportRowSchema>;
export type ArenaPassportList = z.infer<typeof arenaPassportListSchema>;
export type ArenaAthleteLevel = (typeof ARENA_ATHLETE_LEVELS)[number];
export type ArenaPassportFields = z.infer<typeof arenaPassportFieldsSchema>;
export type ArenaPassportUpdate = z.infer<typeof arenaPassportUpdateSchema>;
export type ArenaPassport = z.infer<typeof arenaPassportSchema>;
export type ArenaOwnPassport = z.infer<typeof arenaOwnPassportSchema>;
export type ArenaPassportPicturePayload = z.infer<typeof arenaPassportPicturePayloadSchema>;
export type ArenaPassportPictureVariant = z.infer<typeof arenaPassportPictureVariantSchema>;
