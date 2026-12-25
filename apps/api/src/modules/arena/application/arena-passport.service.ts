import {
  ARENA_ADULT_AGE,
  ageOn,
  arenaOwnPassportSchema,
  arenaPassportSchema,
  type ArenaOwnPassport,
  type ArenaPassport,
  type ArenaPassportUpdate,
} from "@hooma/contracts/arena-passport";
import type {
  ArenaChallengeIdentity,
  ArenaChallengeIdentityReader,
} from "../../identity/application/arena-challenge-identity.reader.js";
import { ArenaChallengeError } from "../domain/arena-challenge-error.js";
import { ArenaPassportError } from "../domain/arena-passport-error.js";
import { enrollmentResponse } from "./arena-enrollment.service.js";
import {
  OWN_PICTURES_PATH,
  publicPicturesPath,
  type ArenaPassportPictures,
} from "./arena-passport-pictures.js";
import type { ArenaPassportRecord, ArenaPassportRepository } from "./arena-passport.repository.js";

type Picture = { readonly body: Uint8Array; readonly contentType: string };

/** The Athlete Passport: what the athlete wrote, and how much of it others may see. */
export class ArenaPassportService {
  constructor(
    private readonly repository: ArenaPassportRepository,
    private readonly identity: ArenaChallengeIdentityReader,
    private readonly pictures: ArenaPassportPictures,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** For anyone. An athlete who is hidden, left, banned or unknown is simply not found. */
  async getPublic(username: string): Promise<ArenaPassport> {
    const { person, record } = await this.shown(username);
    return this.asSeen(person, record, publicPicturesPath(person.username));
  }

  async getPublicPicture(username: string, mediaId: string): Promise<Uint8Array> {
    const { person, record } = await this.shown(username);
    return this.picture(person.userId, record, mediaId);
  }

  async getMine(userId: string): Promise<ArenaOwnPassport> {
    const [record, [person]] = await Promise.all([
      this.repository.read(userId),
      this.identity.readAuthorizedParticipants([userId]),
    ]);
    if (!person) throw this.notFound();
    return arenaOwnPassportSchema.parse({
      enrollment: enrollmentResponse(record.enrollment),
      passport: this.asSeen(person, record, OWN_PICTURES_PATH),
      fields: record.fields,
      ownPhoto: record.photoMediaId !== null,
    });
  }

  async getMyPicture(userId: string, mediaId: string): Promise<Uint8Array> {
    return this.picture(userId, await this.repository.read(userId), mediaId);
  }

  async update(userId: string, input: ArenaPassportUpdate): Promise<ArenaOwnPassport> {
    await this.requireEnrolled(userId);
    await this.repository.update(userId, input);
    return this.getMine(userId);
  }

  async setPhoto(userId: string, picture: Picture | null): Promise<ArenaOwnPassport> {
    await this.requireEnrolled(userId);
    const mediaId =
      picture && (await this.pictures.store(userId, "master", picture.body, picture.contentType));
    await this.repository.setPhoto(userId, mediaId);
    return this.getMine(userId);
  }

  async addHighlight(
    userId: string,
    input: { readonly title: string; readonly link: string },
    cover: Picture,
  ): Promise<ArenaOwnPassport> {
    await this.requireEnrolled(userId);
    const coverMediaId = await this.pictures.store(userId, "card", cover.body, cover.contentType);
    await this.repository.addHighlight(userId, { ...input, coverMediaId });
    return this.getMine(userId);
  }

  async removeHighlight(userId: string, highlightId: string): Promise<ArenaOwnPassport> {
    await this.repository.removeHighlight(userId, highlightId);
    return this.getMine(userId);
  }

  private async shown(username: string) {
    const userId = await this.identity.findUserIdByUsername(username);
    if (!userId) throw this.notFound();
    const [record, [person]] = await Promise.all([
      this.repository.read(userId),
      this.identity.readPublicAthletes([userId]),
    ]);
    if (!person || !record.enrollment?.shown) throw this.notFound();
    return { person, record };
  }

  private async picture(userId: string, record: ArenaPassportRecord, mediaId: string) {
    if (record.photoMediaId === mediaId) return this.pictures.read(userId, mediaId, "master");
    if (record.highlights.some(({ coverMediaId }) => coverMediaId === mediaId))
      return this.pictures.read(userId, mediaId, "card");
    throw new ArenaPassportError(404, "ARENA_PICTURE_NOT_FOUND", "Picture not found");
  }

  private asSeen(
    person: ArenaChallengeIdentity,
    record: ArenaPassportRecord,
    picturePath: string,
  ): ArenaPassport {
    const { birthDate, showAge, showMeasurements, ...fields } = record.fields;
    const sports = record.enrollment?.sports ?? [];
    const age = birthDate ? ageOn(birthDate, this.now()) : null;
    const child = age !== null && age < ARENA_ADULT_AGE;
    const measured = showMeasurements && !child;
    return arenaPassportSchema.parse({
      ...fields,
      username: person.username,
      displayName: person.displayName,
      photoUrl: record.photoMediaId ? `${picturePath}/${record.photoMediaId}` : person.photoUrl,
      nickname: record.enrollment?.nickname ?? null,
      sports,
      city: child ? null : fields.city,
      age: showAge && !child ? age : null,
      heightCm: measured ? fields.heightCm : null,
      weightKg: measured ? fields.weightKg : null,
      personalBests: fields.personalBests.filter(({ sport }) => sports.includes(sport)),
      highlights: record.highlights.map(({ id, title, link, coverMediaId }) => ({
        id,
        title,
        link,
        coverUrl: `${picturePath}/${coverMediaId}`,
      })),
    });
  }

  private async requireEnrolled(userId: string) {
    if (!(await this.repository.read(userId)).enrollment)
      throw new ArenaChallengeError(409, "ARENA_ENROLLMENT_REQUIRED", "Choose your sports first");
  }

  private notFound() {
    return new ArenaPassportError(404, "ARENA_PASSPORT_NOT_FOUND", "Athlete not found");
  }
}
