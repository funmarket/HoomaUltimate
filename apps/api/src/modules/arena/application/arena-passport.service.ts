import {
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

  /** A Passport needs no Arena. Publishing it needs at least one sport. */
  async update(userId: string, input: ArenaPassportUpdate): Promise<ArenaOwnPassport> {
    const { enrollment } = await this.repository.read(userId);
    await this.repository.update(userId, (current) => {
      const published = input.published ?? current.published;
      if (input.cardLinked && !published)
        throw this.refused("ARENA_PASSPORT_NOT_PUBLISHED", "Publish your Passport first");
      let sports = input.sports ?? current.sports;
      // Publishing with none chosen takes the sports already chosen in Arena.
      if (published && !current.published && !sports.length) sports = enrollment?.sports ?? [];
      if (published && !sports.length)
        throw this.refused("ARENA_PASSPORT_SPORT_REQUIRED", "Choose at least one sport");
      return { ...input, sports, ...(published ? {} : { cardLinked: false }) };
    });
    return this.getMine(userId);
  }

  async setPhoto(userId: string, picture: Picture | null): Promise<ArenaOwnPassport> {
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
    if (!person || !record.fields.published) throw this.notFound();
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
    const { birthDate, showAge, showMeasurements, published, cardLinked, ...fields } =
      record.fields;
    const sports = fields.sports.length ? fields.sports : (record.enrollment?.sports ?? []);
    const age = birthDate ? ageOn(birthDate, this.now()) : null;
    return arenaPassportSchema.parse({
      ...fields,
      username: person.username,
      displayName: person.displayName,
      photoUrl: record.photoMediaId ? `${picturePath}/${record.photoMediaId}` : person.photoUrl,
      nickname: record.enrollment?.nickname ?? null,
      sports,
      card:
        published && cardLinked && record.enrollment?.shown
          ? {
              username: person.username,
              displayName: person.displayName,
              photoUrl: record.photoMediaId
                ? `${picturePath}/${record.photoMediaId}`
                : person.photoUrl,
              nickname: record.enrollment.nickname,
              sports: record.enrollment.sports,
              passportOpen: true,
            }
          : null,
      age: showAge ? age : null,
      heightCm: showMeasurements ? fields.heightCm : null,
      weightKg: showMeasurements ? fields.weightKg : null,
      personalBests: fields.personalBests.filter(({ sport }) => sports.includes(sport)),
      highlights: record.highlights.map(({ id, title, link, coverMediaId }) => ({
        id,
        title,
        link,
        coverUrl: `${picturePath}/${coverMediaId}`,
      })),
    });
  }

  private refused(code: ArenaPassportError["code"], message: string) {
    return new ArenaPassportError(409, code, message);
  }

  private notFound() {
    return new ArenaPassportError(404, "ARENA_PASSPORT_NOT_FOUND", "Athlete not found");
  }
}
