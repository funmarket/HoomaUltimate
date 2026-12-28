import assert from "node:assert/strict";
import test from "node:test";
import { arenaEnrollmentUpdateSchema } from "@hooma/contracts/arena";
import type {
  ArenaEnrollmentRecord,
  ArenaEnrollmentRepository,
} from "../apps/api/src/modules/arena/application/arena-enrollment.repository.js";
import { ArenaEnrollmentService } from "../apps/api/src/modules/arena/application/arena-enrollment.service.js";

function createRepository() {
  let record: ArenaEnrollmentRecord | null = null;
  const repository: ArenaEnrollmentRepository = {
    async findActiveByUserId() {
      return record;
    },
    async saveSports(_userId, sports, nickname) {
      record = {
        enrolled: true,
        nickname,
        sports: [...sports],
        shown: false,
        updatedAt: new Date("2026-12-12T12:00:00Z"),
      };
      return record;
    },
    async setShown() {
      return record;
    },
    async withdraw() {
      record = null;
    },
  };
  return { repository, getRecord: () => record };
}

test("withdrawal clears private sports, and the same account can enroll again", async () => {
  const { repository, getRecord } = createRepository();
  const service = new ArenaEnrollmentService(repository, {
    someoneIsUnder18: async () => false,
    someoneIsUnder16: async () => false,
  });

  await service.saveMine("user-1", { privateConsent: true, over16: true, sports: ["FOOTBALL"] });
  assert.equal(getRecord()?.enrolled, true);

  assert.deepEqual(await service.withdrawMine("user-1"), {
    enrolled: false,
    nickname: null,
    sports: [],
    shown: false,
    photoUrl: null,
    updatedAt: null,
  });
  assert.equal(getRecord(), null);
  assert.equal(
    (await service.saveMine("user-1", { privateConsent: true, over16: true, sports: ["SWIMMING"] }))
      .enrolled,
    true,
  );
});

test("enrollment requires private consent and unique canonical sports", () => {
  const valid = arenaEnrollmentUpdateSchema.safeParse({
    privateConsent: true,
    over16: true,
    nickname: "Runner",
    sports: ["CYCLING", "GYM_FITNESS"],
  });
  const noConsent = arenaEnrollmentUpdateSchema.safeParse({
    privateConsent: false,
    sports: ["RUNNING"],
  });
  const duplicate = arenaEnrollmentUpdateSchema.safeParse({
    privateConsent: true,
    over16: true,
    sports: ["RUNNING", "RUNNING"],
  });
  const empty = arenaEnrollmentUpdateSchema.safeParse({
    privateConsent: true,
    over16: true,
    sports: [],
  });
  const invented = arenaEnrollmentUpdateSchema.safeParse({
    privateConsent: true,
    over16: true,
    sports: ["E_SPORTS"],
  });

  assert.equal(valid.success, true);
  assert.equal(noConsent.success, false);
  assert.equal(duplicate.success, false);
  assert.equal(empty.success, false);
  assert.equal(invented.success, false);
  assert.equal(
    arenaEnrollmentUpdateSchema.safeParse({
      privateConsent: true,
      over16: true,
      nickname: "x".repeat(101),
      sports: ["RUNNING"],
    }).success,
    false,
  );
});
