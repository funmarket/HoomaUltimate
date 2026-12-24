import type { PrismaClient } from "@hooma/database";
import type {
  PlayLookingFor,
  PlayPlayerAvailabilityInput,
  PlayPlayerListingInput,
} from "@hooma/contracts/play";
import type {
  PlayMyListingRow,
  PlayPlayerListingRepository,
} from "../application/play.repository.js";

const publicProjection = {
  id: true,
  userId: true,
  lookingForGame: true,
  lookingForTeam: true,
  updatedAt: true,
  user: {
    select: {
      presentation: {
        select: {
          username: true,
          displayName: true,
          photoUrl: true,
          bio: true,
        },
      },
    },
  },
} as const;

const myProjection = {
  id: true,
  isPublished: true,
  lookingForGame: true,
  lookingForTeam: true,
  createdAt: true,
  updatedAt: true,
} as const;

function intentionWhere(intention: PlayLookingFor) {
  return intention === "GAME" ? { lookingForGame: true } : { lookingForTeam: true };
}

export class PrismaPlayPlayerListingRepository implements PlayPlayerListingRepository {
  constructor(private readonly db: PrismaClient) {}

  async listPublic(limit: number) {
    const rows = await this.db.playPlayerListing.findMany({
      where: { isPublished: true },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: limit,
      select: publicProjection,
    });
    return {
      items: rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        lookingForGame: row.lookingForGame,
        lookingForTeam: row.lookingForTeam,
        updatedAt: row.updatedAt,
        presentation: row.user.presentation,
      })),
    };
  }

  getMine(userId: string): Promise<PlayMyListingRow | null> {
    return this.db.playPlayerListing.findUnique({ where: { userId }, select: myProjection });
  }

  setMyAvailability(userId: string, input: PlayPlayerAvailabilityInput) {
    // Only the fields sent are written, so one intention never overwrites the other.
    const fields = {
      ...(input.isPublished !== undefined ? { isPublished: input.isPublished } : {}),
      ...(input.lookingForGame !== undefined ? { lookingForGame: input.lookingForGame } : {}),
      ...(input.lookingForTeam !== undefined ? { lookingForTeam: input.lookingForTeam } : {}),
    };
    return this.db.playPlayerListing.upsert({
      where: { userId },
      // A card first created by an intention change stays private until it is published.
      create: { userId, isPublished: false, ...fields },
      update: fields,
      select: myProjection,
    });
  }

  saveMyLegacyChoice(userId: string, input: PlayPlayerListingInput) {
    const fields = {
      isPublished: true,
      lookingForGame: input.lookingFor === "GAME",
      lookingForTeam: input.lookingFor === "TEAM",
    };
    return this.db.playPlayerListing.upsert({
      where: { userId },
      create: { userId, ...fields },
      update: fields,
      select: myProjection,
    });
  }

  async unpublishMine(userId: string): Promise<boolean> {
    const result = await this.db.playPlayerListing.updateMany({
      where: { userId, isPublished: true },
      data: { isPublished: false },
    });
    return result.count > 0;
  }

  resolveTarget(listingId: string, intention: PlayLookingFor) {
    return this.db.playPlayerListing
      .findFirst({
        where: { id: listingId, isPublished: true, ...intentionWhere(intention) },
        select: { id: true, userId: true },
      })
      .then((listing) => (listing ? { listingId: listing.id, userId: listing.userId } : null));
  }

  async listByUserIds(userIds: string[], intention: PlayLookingFor) {
    if (!userIds.length) return [];
    const listings = await this.db.playPlayerListing.findMany({
      where: { userId: { in: userIds }, isPublished: true, ...intentionWhere(intention) },
      select: { id: true, userId: true },
    });
    return listings.map((listing) => ({
      listingId: listing.id,
      userId: listing.userId,
    }));
  }
}
