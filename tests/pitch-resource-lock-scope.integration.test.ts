import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient, Prisma } from "@hooma/database";
import { lockPitchResourceForMutation } from "../apps/api/src/modules/pitch/infrastructure/pitch-resource-lock.persistence.js";

const db = getDatabaseClient();

test("a foreign Pitch resource attempt does not lock an independent owner's resource", async () => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const [ownerA, ownerB, admin] = await Promise.all([
    db.user.create({ data: {} }),
    db.user.create({ data: {} }),
    db.user.create({ data: {} }),
  ]);
  const [placeA, placeB] = await Promise.all([
    db.place.create({
      data: {
        slug: `pitch-lock-a-${suffix}`,
        name: `Pitch Lock A ${suffix}`,
        address: "1 Lock Road",
        moderationStatus: "APPROVED",
        suggestedByUserId: ownerA.id,
        ownerships: { create: { userId: ownerA.id, verifiedByUserId: admin.id } },
        capabilities: {
          create: {
            kind: "PITCH",
            status: "APPROVED",
            summary: "Independent Pitch A",
            hourlyRateMinor: 1000,
            currency: "USD",
            reviewedByUserId: admin.id,
          },
        },
      },
      include: { capabilities: true },
    }),
    db.place.create({
      data: {
        slug: `pitch-lock-b-${suffix}`,
        name: `Pitch Lock B ${suffix}`,
        address: "2 Lock Road",
        moderationStatus: "APPROVED",
        suggestedByUserId: ownerB.id,
        ownerships: { create: { userId: ownerB.id, verifiedByUserId: admin.id } },
        capabilities: {
          create: {
            kind: "PITCH",
            status: "APPROVED",
            summary: "Independent Pitch B",
            hourlyRateMinor: 1000,
            currency: "USD",
            reviewedByUserId: admin.id,
          },
        },
      },
      include: { capabilities: true },
    }),
  ]);
  const resourceB = await db.pitchResource.create({
    data: {
      pitchCapabilityId: placeB.capabilities[0]!.id,
      name: "Field B",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
    },
  });
  const [resourceA1, resourceA2] = await Promise.all(
    ["Field A1", "Field A2"].map((name) =>
      db.pitchResource.create({
        data: {
          pitchCapabilityId: placeA.capabilities[0]!.id,
          name,
          format: "FIVE_V_FIVE",
          surfaceType: "ARTIFICIAL_TURF",
          environment: "OUTDOOR",
        },
      }),
    ),
  );
  let releaseResourceLock!: () => void;
  let reportResourceLocked!: () => void;
  let reportAttemptStarted!: () => void;
  let attemptPid = 0;
  let blockerPid = 0;
  const resourceLocked = new Promise<void>((resolve) => (reportResourceLocked = resolve));
  const attemptStarted = new Promise<void>((resolve) => (reportAttemptStarted = resolve));
  const blocker = db.$transaction(async (tx) => {
    const [backend] = await tx.$queryRaw<Array<{ pid: number }>>(Prisma.sql`
      SELECT pg_backend_pid() AS pid
    `);
    blockerPid = backend!.pid;
    await tx.$queryRaw(Prisma.sql`
      SELECT "id" FROM "PitchResource" WHERE "id" = ${resourceB.id} FOR UPDATE
    `);
    reportResourceLocked();
    await new Promise<void>((resolve) => (releaseResourceLock = resolve));
  });
  await resourceLocked;
  const attempt = db.$transaction(async (tx) => {
    const [backend] = await tx.$queryRaw<Array<{ pid: number }>>(Prisma.sql`
      SELECT pg_backend_pid() AS pid
    `);
    attemptPid = backend!.pid;
    reportAttemptStarted();
    return lockPitchResourceForMutation(tx, placeA.capabilities[0]!.id, resourceB.id);
  });
  await attemptStarted;

  let observedBlock = false;
  const waitUntil = Date.now() + 1_000;
  try {
    while (!observedBlock && Date.now() < waitUntil) {
      const [activity] = await db.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
        SELECT COUNT(*) AS count
        FROM pg_stat_activity
        WHERE pid = ${attemptPid}
          AND wait_event_type = 'Lock'
          AND ${blockerPid} = ANY(pg_blocking_pids(pid))
      `);
      observedBlock = Number(activity?.count ?? 0) > 0;
      if (!observedBlock) await new Promise((resolve) => setTimeout(resolve, 20));
    }
  } finally {
    releaseResourceLock();
    await blocker;
  }
  const outcome = await attempt;
  let releaseIndependentLock!: () => void;
  let reportIndependentLocked!: () => void;
  let reportIndependentAttemptStarted!: () => void;
  let independentAttemptPid = 0;
  let independentBlockerPid = 0;
  const independentLocked = new Promise<void>((resolve) => (reportIndependentLocked = resolve));
  const independentAttemptStarted = new Promise<void>(
    (resolve) => (reportIndependentAttemptStarted = resolve),
  );
  const independentBlocker = db.$transaction(async (tx) => {
    const [backend] = await tx.$queryRaw<Array<{ pid: number }>>(Prisma.sql`
      SELECT pg_backend_pid() AS pid
    `);
    independentBlockerPid = backend!.pid;
    await tx.$queryRaw(Prisma.sql`
      SELECT "id" FROM "PitchResource" WHERE "id" = ${resourceA1.id} FOR UPDATE
    `);
    reportIndependentLocked();
    await new Promise<void>((resolve) => (releaseIndependentLock = resolve));
  });
  await independentLocked;
  const independentAttempt = db.$transaction(async (tx) => {
    const [backend] = await tx.$queryRaw<Array<{ pid: number }>>(Prisma.sql`
      SELECT pg_backend_pid() AS pid
    `);
    independentAttemptPid = backend!.pid;
    reportIndependentAttemptStarted();
    return lockPitchResourceForMutation(tx, placeA.capabilities[0]!.id, resourceA2.id);
  });
  await independentAttemptStarted;
  let independentObservedBlock = false;
  const independentWaitUntil = Date.now() + 1_000;
  try {
    while (!independentObservedBlock && Date.now() < independentWaitUntil) {
      const [activity] = await db.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
        SELECT COUNT(*) AS count
        FROM pg_stat_activity
        WHERE pid = ${independentAttemptPid}
          AND wait_event_type = 'Lock'
          AND ${independentBlockerPid} = ANY(pg_blocking_pids(pid))
      `);
      independentObservedBlock = Number(activity?.count ?? 0) > 0;
      if (!independentObservedBlock) await new Promise((resolve) => setTimeout(resolve, 20));
    }
  } finally {
    releaseIndependentLock();
    await independentBlocker;
  }
  const independentOutcome = await independentAttempt;
  await db.pitchResource.deleteMany({
    where: { id: { in: [resourceA1.id, resourceA2.id, resourceB.id] } },
  });
  await db.place.deleteMany({ where: { id: { in: [placeA.id, placeB.id] } } });
  await db.user.deleteMany({ where: { id: { in: [ownerA.id, ownerB.id, admin.id] } } });
  assert.equal(
    observedBlock,
    false,
    "wrong-capability resource ids must not acquire their row lock",
  );
  assert.deepEqual(outcome, { kind: "RESOURCE_NOT_FOUND" });
  assert.equal(
    independentObservedBlock,
    false,
    "locking one field must not wait on a different field under the same Pitch capability",
  );
  assert.deepEqual(independentOutcome, { kind: "LOCKED" });
});
