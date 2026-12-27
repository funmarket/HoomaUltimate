import { randomUUID } from "node:crypto";
import {
  arenaDisputeListSchema,
  arenaScoresAllowed,
  type ArenaDisputeResolution,
} from "@hooma/contracts/arena";
import {
  DEFAULT_INTENDED_HTTP_MAX_BYTES,
  MediaProcessingError,
  PHOTO_STANDARD,
  processMedia,
  type MediaInputContentType,
} from "@hooma/media-processing";
import type { ObjectStorage } from "@hooma/storage";
import type { ArenaChallengeIdentityReader } from "../../identity/application/arena-challenge-identity.reader.js";
import type { PlatformAdminAuthorizer } from "../../platform-admin/application/platform-admin.authorizer.js";
import { ArenaChallengeError } from "../domain/arena-challenge-error.js";
import type { ArenaChallengeService } from "./arena-challenge.service.js";
import type { ArenaResultRepository } from "./arena-result.repository.js";

/** How a challenge ended: each athlete's report with a photo, and an admin when they differ. */
export class ArenaResultService {
  constructor(
    private readonly repository: ArenaResultRepository,
    private readonly challenges: ArenaChallengeService,
    private readonly identity: ArenaChallengeIdentityReader,
    private readonly storage: ObjectStorage | null,
    private readonly admins: PlatformAdminAuthorizer,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async report(
    viewerId: string,
    challengeId: string,
    input: {
      challengerScore: number;
      challengedScore: number;
      photo: Uint8Array;
      contentType: string;
    },
  ) {
    const { ruleSet, status, liveVotePending } = await this.challenges.getMine(
      viewerId,
      challengeId,
    );
    if (status !== "ACCEPTED" && status !== "RESULT_PENDING") throw unavailable();
    if (liveVotePending) {
      throw new ArenaChallengeError(
        409,
        "ARENA_RESULT_ACTION_UNAVAILABLE",
        "The live vote decides this one.",
      );
    }
    if (!arenaScoresAllowed(ruleSet, input.challengerScore, input.challengedScore)) {
      throw new ArenaChallengeError(
        400,
        "ARENA_RESULT_INVALID",
        "This result does not fit the agreed challenge",
      );
    }
    const photo = await readPhoto(input.photo, input.contentType);
    const storage = this.ready();
    const key = `arena-result-proofs/${challengeId}/${randomUUID()}`;
    await storage.put(key, photo.body, photo.contentType);
    const record = await this.repository.report({
      challengeId,
      actorUserId: viewerId,
      challengerScore: input.challengerScore,
      challengedScore: input.challengedScore,
      proofObjectKey: key,
      proofContentType: photo.contentType,
      now: this.now(),
    });
    if (!record) {
      await storage.remove(key);
      throw unavailable();
    }
    return this.challenges.serialize(record, viewerId);
  }

  async listDisputes(adminId: string) {
    await this.admins.requirePlatformAdmin(adminId);
    const disputes = await this.repository.listDisputes();
    const people = await this.identity.readAuthorizedParticipants([
      ...new Set(disputes.flatMap((item) => [item.challengerUserId, item.challengedUserId])),
    ]);
    const byId = new Map(people.map((person) => [person.userId, person]));
    return arenaDisputeListSchema.parse({
      items: disputes.flatMap((item) => {
        const challenger = byId.get(item.challengerUserId);
        const challenged = byId.get(item.challengedUserId);
        if (!challenger || !challenged) return [];
        return [
          {
            challengeId: item.challengeId,
            ruleSet: item.ruleSet,
            amount: item.amount,
            challenger: { username: challenger.username, displayName: challenger.displayName },
            challenged: { username: challenged.username, displayName: challenged.displayName },
            reports: item.reports.map((report) => ({
              revision: report.revision,
              submittedByRole:
                report.submittedByUserId === item.challengerUserId ? "CHALLENGER" : "CHALLENGED",
              challengerScore: report.challengerScore,
              challengedScore: report.challengedScore,
              hasPhoto: Boolean(report.proofObjectKey),
            })),
          },
        ];
      }),
    });
  }

  async readProof(adminId: string, challengeId: string, revision: number) {
    await this.admins.requirePlatformAdmin(adminId);
    const key = await this.repository.findProof(challengeId, revision);
    if (!key) {
      throw new ArenaChallengeError(404, "ARENA_CHALLENGE_NOT_FOUND", "Photo not found");
    }
    return this.ready().get(key);
  }

  async resolveDispute(adminId: string, challengeId: string, resolution: ArenaDisputeResolution) {
    await this.admins.requirePlatformAdmin(adminId);
    const resolved = await this.repository.resolveDispute({
      challengeId,
      adminUserId: adminId,
      resolution,
      now: this.now(),
    });
    if (!resolved) throw unavailable();
  }

  private ready() {
    if (!this.storage) {
      throw new ArenaChallengeError(
        503,
        "ARENA_RESULT_PHOTO_UNAVAILABLE",
        "Photos cannot be saved right now",
      );
    }
    return this.storage;
  }
}

const unavailable = () =>
  new ArenaChallengeError(
    409,
    "ARENA_RESULT_ACTION_UNAVAILABLE",
    "This result can no longer be changed",
  );

/** A real picture, re-encoded so the phone's location and other details are not kept. */
async function readPhoto(body: Uint8Array, contentType: string) {
  if (!body.byteLength || body.byteLength > DEFAULT_INTENDED_HTTP_MAX_BYTES) {
    throw new ArenaChallengeError(
      body.byteLength ? 413 : 400,
      "ARENA_RESULT_PHOTO_INVALID",
      "Add a photo of at most 5 MB",
    );
  }
  try {
    const { variants } = await processMedia({
      body,
      contentType: contentType as MediaInputContentType,
      profile: PHOTO_STANDARD,
      requestedVariants: ["master"],
      maxInputBytes: DEFAULT_INTENDED_HTTP_MAX_BYTES,
    });
    return variants[0]!;
  } catch (error) {
    if (!(error instanceof MediaProcessingError)) throw error;
    throw new ArenaChallengeError(
      415,
      "ARENA_RESULT_PHOTO_INVALID",
      "Add a JPEG, PNG or WebP photo",
    );
  }
}
