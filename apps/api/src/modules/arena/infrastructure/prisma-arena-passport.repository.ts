import {
  ARENA_HIGHLIGHT_LIMIT,
  ARENA_PASSPORT_PICTURE_TOPIC,
  arenaPassportFieldsSchema,
  type ArenaPassportFields,
  type ArenaPassportPicturePayload,
} from "@hooma/contracts/arena-passport";
import type { Prisma, PrismaClient } from "@hooma/database";
import type {
  ArenaPassportDecision,
  ArenaPassportRecord,
  ArenaPassportRepository,
} from "../application/arena-passport.repository.js";
import { ArenaPassportError } from "../domain/arena-passport-error.js";
import { enrollmentWithPhoto, mapEnrollment } from "./prisma-arena-enrollment.repository.js";

/** How long a stored picture may wait to be used before it is cleaned up. */
const UNUSED_PICTURE_MS = 60 * 60 * 1000;

const EMPTY: ArenaPassportFields = {
  city: null,
  country: null,
  sports: [],
  published: false,
  cardLinked: false,
  openToOpportunities: false,
  club: null,
  level: null,
  disciplines: [],
  languages: [],
  bestResult: null,
  personalBests: [],
  hobbies: [],
  hero: null,
  story: null,
  birthDate: null,
  heightCm: null,
  weightKg: null,
  showAge: false,
  showMeasurements: false,
};

export class PrismaArenaPassportRepository implements ArenaPassportRepository {
  constructor(private readonly database: PrismaClient) {}

  async read(userId: string): Promise<ArenaPassportRecord> {
    const [enrollment, row] = await Promise.all([
      this.database.arenaEnrollment.findFirst({
        where: { userId, withdrawnAt: null },
        include: enrollmentWithPhoto,
      }),
      this.database.arenaAthletePassport.findUnique({
        where: { userId },
        include: { highlights: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
      }),
    ]);
    const names = Object.keys(EMPTY) as (keyof ArenaPassportFields)[];
    return {
      enrollment: enrollment && mapEnrollment(enrollment),
      fields: row
        ? arenaPassportFieldsSchema.parse({
            ...Object.fromEntries(
              names.map((name) => [name, name === "published" ? !!row.publishedAt : row[name]]),
            ),
            birthDate: row.birthDate?.toISOString().slice(0, 10) ?? null,
          })
        : EMPTY,
      photoMediaId: row?.photoMediaId ?? null,
      highlights: row?.highlights ?? [],
    };
  }

  async update(userId: string, decide: ArenaPassportDecision): Promise<void> {
    await this.database.$transaction(async (transaction) => {
      const current = await this.lock(transaction, userId);
      const { birthDate, published, ...input } = decide({
        sports: current.sports as ArenaPassportFields["sports"],
        published: current.publishedAt !== null,
        cardLinked: current.cardLinked,
      });
      await transaction.arenaAthletePassport.update({
        where: { userId },
        data: {
          ...(Object.fromEntries(
            Object.entries(input).filter(([, value]) => value !== undefined),
          ) as Omit<Prisma.ArenaAthletePassportUncheckedUpdateInput, "userId">),
          ...(birthDate === undefined ? {} : { birthDate: birthDate && new Date(birthDate) }),
          ...(published === undefined || published === (current.publishedAt !== null)
            ? {}
            : { publishedAt: published ? new Date() : null }),
        },
      });
    });
  }

  readonly prepare = async (picture: ArenaPassportPicturePayload): Promise<void> => {
    await this.cleanLater(this.database, picture, new Date(Date.now() + UNUSED_PICTURE_MS));
  };

  async setPhoto(userId: string, mediaId: string | null): Promise<void> {
    await this.database.$transaction(async (transaction) => {
      const { photoMediaId } = await this.lock(transaction, userId);
      if (mediaId) await this.adopt(transaction, userId, mediaId);
      await transaction.arenaAthletePassport.update({
        where: { userId },
        data: { photoMediaId: mediaId },
      });
      if (photoMediaId)
        await this.cleanLater(transaction, { userId, mediaId: photoMediaId, variant: "master" });
    });
  }

  async addHighlight(
    userId: string,
    input: { readonly title: string; readonly link: string; readonly coverMediaId: string },
  ): Promise<void> {
    await this.database.$transaction(async (transaction) => {
      await this.lock(transaction, userId);
      const count = await transaction.arenaPassportHighlight.count({ where: { userId } });
      if (count >= ARENA_HIGHLIGHT_LIMIT) {
        throw new ArenaPassportError(
          409,
          "ARENA_HIGHLIGHT_LIMIT",
          `You can show ${ARENA_HIGHLIGHT_LIMIT} highlights. Remove one first.`,
        );
      }
      await this.adopt(transaction, userId, input.coverMediaId);
      await transaction.arenaPassportHighlight.create({ data: { userId, ...input } });
    });
  }

  async removeHighlight(userId: string, highlightId: string): Promise<void> {
    await this.database.$transaction(async (transaction) => {
      await this.lock(transaction, userId);
      const found = await transaction.arenaPassportHighlight.findFirst({
        where: { id: highlightId, userId },
      });
      // Removed already, perhaps on another phone: that is what was asked for.
      if (!found) return;
      await transaction.arenaPassportHighlight.delete({ where: { id: found.id } });
      await this.cleanLater(transaction, { userId, mediaId: found.coverMediaId, variant: "card" });
    });
  }

  /** One change to a Passport at a time. */
  private async lock(transaction: Prisma.TransactionClient, userId: string) {
    await transaction.$executeRaw`
      INSERT INTO "ArenaAthletePassport" ("userId", "updatedAt") VALUES (${userId}, NOW())
      ON CONFLICT ("userId") DO NOTHING
    `;
    await transaction.$queryRaw`
      SELECT "userId" FROM "ArenaAthletePassport" WHERE "userId" = ${userId} FOR UPDATE
    `;
    return transaction.arenaAthletePassport.findUniqueOrThrow({
      where: { userId },
      select: { photoMediaId: true, sports: true, publishedAt: true, cardLinked: true },
    });
  }

  /** The picture is used now: its cleanup must not run. */
  private async adopt(transaction: Prisma.TransactionClient, userId: string, mediaId: string) {
    const kept = await transaction.outboxEvent.deleteMany({
      where: {
        id: mediaId,
        topic: ARENA_PASSPORT_PICTURE_TOPIC,
        aggregateId: userId,
        status: "PENDING",
        claimedAt: null,
        availableAt: { gt: new Date() },
      },
    });
    if (kept.count !== 1) throw new Error("Arena picture is missing or already cleaned up");
  }

  private async cleanLater(
    database: Prisma.TransactionClient,
    payload: ArenaPassportPicturePayload,
    availableAt = new Date(),
  ) {
    await database.outboxEvent.create({
      data: {
        id: payload.mediaId,
        topic: ARENA_PASSPORT_PICTURE_TOPIC,
        aggregateType: "ArenaAthletePassport",
        aggregateId: payload.userId,
        payload,
        availableAt,
      },
    });
  }
}
