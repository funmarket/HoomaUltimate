import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { GAMER_MATCH_PROOF_CLEANUP_TOPIC } from "@hooma/contracts/gamers";
import { getDatabaseClient, lockGamerMatchForUpdate } from "@hooma/database";
import { gamerMatchProofObjectKey } from "../packages/domain/src/gamers/proof-object-key.ts";
import { PrismaGamerMatchRepository } from "../apps/api/src/modules/gamers/infrastructure/prisma-gamer-match.repository.ts";
import { createGamerMatchProofCleanupHandler } from "../apps/worker/src/gamers/match-proof-cleanup.ts";
import { reconcileGamerMatches } from "../apps/worker/src/gamers/match-reconciliation.ts";
import type { ObjectStorage } from "@hooma/storage";

const db = getDatabaseClient();
const prefix = "ea-fc-protocol-";
// The repository only needs the audit writer for dispute resolution, which these tests do not call.
const repository = new PrismaGamerMatchRepository(db, {} as never);

async function cleanup() {
  const presentations = await db.userPresentation.findMany({
    where: { username: { startsWith: prefix } },
    select: { userId: true },
  });
  const userIds = presentations.map((item) => item.userId);
  if (userIds.length) await db.user.deleteMany({ where: { id: { in: userIds } } });
}

async function createMatch(
  suffix: string,
  match: { status: "IN_PROGRESS" | "PENDING_VERIFICATION" | "VERIFIED"; deadline?: Date | null },
) {
  const game = await db.gamerGame.findUnique({ where: { slug: "ea-sports-fc-mobile" } });
  if (!game) throw new Error("EA SPORTS FC Mobile game is not seeded");
  const users = [];
  for (const side of ["a", "b"]) {
    const user = await db.user.create({
      data: {
        identities: ["GAMER"],
        presentation: {
          create: { username: `${prefix}${suffix}-${side}`, displayName: `EA ${side} ${suffix}` },
        },
      },
    });
    const profile = await db.gamerProfile.create({
      data: {
        userId: user.id,
        gameId: game.id,
        handle: `${suffix}-${side}`,
        openToChallenge: true,
      },
    });
    users.push(profile);
  }
  const [challenger, challenged] = users;
  if (!challenger || !challenged) throw new Error("fixture profiles were not created");
  const challenge = await db.gamerChallenge.create({
    data: {
      gameId: game.id,
      challengerProfileId: challenger.id,
      challengedProfileId: challenged.id,
      pairKey: [challenger.id, challenged.id].sort().join(":"),
      status: "ACCEPTED",
      respondedAt: new Date(),
    },
  });
  return db.gamerMatchSession.create({
    data: {
      challengeId: challenge.id,
      status: match.status,
      roomCode: "582910",
      submissionDeadline: match.deadline ?? null,
    },
  });
}

function submissionInput(matchId: string, side: "CHALLENGER" | "CHALLENGED", key: string) {
  return {
    matchId,
    side,
    challengerScore: 3,
    challengedScore: 1,
    proofObjectKey: key,
    proofContentType: "image/png",
    proofSizeBytes: 10,
    deadline: new Date(Date.now() + 60_000),
  };
}

/** Polls PostgreSQL until another session is waiting on a lock, so the protected operation is known to be blocked. */
async function waitUntilBlockedOnLock(timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const rows = await db.$queryRaw<{ waiting: bigint }[]>`
      SELECT count(*)::bigint AS waiting
      FROM pg_stat_activity
      WHERE datname = current_database()
        AND pid <> pg_backend_pid()
        AND wait_event_type = 'Lock'`;
    if (Number(rows[0]?.waiting ?? 0) > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("Expected a session to block on the match row lock");
}

test("reconciliation re-reads submissions under the match lock before it decides", async () => {
  await cleanup();
  // Without the lock, a reconciler that read one submission before the deadline would verify it as a timeout.
  const match = await createMatch("recon-vs-submit", {
    status: "PENDING_VERIFICATION",
    deadline: new Date(Date.now() - 60_000),
  });
  await db.gamerMatchSubmission.create({
    data: {
      matchSessionId: match.id,
      side: "CHALLENGER",
      challengerScore: 3,
      challengedScore: 1,
      proofObjectKey: gamerMatchProofObjectKey({
        matchId: match.id,
        side: "CHALLENGER",
        evidenceId: randomUUID(),
      }),
      proofContentType: "image/png",
      proofSizeBytes: 10,
    },
  });

  let reconciling: ReturnType<typeof reconcileGamerMatches> | undefined;
  await db.$transaction(async (tx) => {
    assert.equal(await lockGamerMatchForUpdate(tx, match.id), true);
    // A concurrent submission that conflicts with the first one, committed only when the transaction ends.
    await tx.gamerMatchSubmission.create({
      data: {
        matchSessionId: match.id,
        side: "CHALLENGED",
        challengerScore: 0,
        challengedScore: 2,
        proofObjectKey: gamerMatchProofObjectKey({
          matchId: match.id,
          side: "CHALLENGED",
          evidenceId: randomUUID(),
        }),
        proofContentType: "image/png",
        proofSizeBytes: 10,
      },
    });
    reconciling = reconcileGamerMatches(db, new Date());
    await waitUntilBlockedOnLock();
  });
  await reconciling;

  const after = await db.gamerMatchSession.findUniqueOrThrow({ where: { id: match.id } });
  assert.equal(after.status, "DISPUTED");
  assert.equal(after.resolution, null);
  assert.equal(after.winnerSide, null);
});

test("a submission cannot move a match out of a protected terminal state", async () => {
  await cleanup();
  const match = await createMatch("terminal", { status: "VERIFIED" });
  const acceptedKey = gamerMatchProofObjectKey({
    matchId: match.id,
    side: "CHALLENGER",
    evidenceId: randomUUID(),
  });
  await db.gamerMatchSubmission.create({
    data: {
      matchSessionId: match.id,
      side: "CHALLENGER",
      challengerScore: 3,
      challengedScore: 1,
      proofObjectKey: acceptedKey,
      proofContentType: "image/png",
      proofSizeBytes: 10,
    },
  });

  const rejectedKey = gamerMatchProofObjectKey({
    matchId: match.id,
    side: "CHALLENGER",
    evidenceId: randomUUID(),
  });
  assert.equal(
    await repository.saveSubmission(submissionInput(match.id, "CHALLENGER", rejectedKey)),
    null,
  );

  const after = await db.gamerMatchSession.findUniqueOrThrow({ where: { id: match.id } });
  assert.equal(after.status, "VERIFIED");
  const submission = await db.gamerMatchSubmission.findUniqueOrThrow({
    where: { matchSessionId_side: { matchSessionId: match.id, side: "CHALLENGER" } },
  });
  assert.equal(submission.proofObjectKey, acceptedKey, "accepted evidence must be preserved");
  const scheduled = await db.outboxEvent.count({
    where: { topic: GAMER_MATCH_PROOF_CLEANUP_TOPIC, aggregateId: match.id },
  });
  assert.equal(scheduled, 0, "a rejected attempt must not schedule the accepted key for cleanup");
});

test("a submission waits for a concurrent verification and is then refused", async () => {
  await cleanup();
  const match = await createMatch("submit-vs-verify", { status: "PENDING_VERIFICATION" });

  let submitting: ReturnType<typeof repository.saveSubmission> | undefined;
  await db.$transaction(async (tx) => {
    assert.equal(await lockGamerMatchForUpdate(tx, match.id), true);
    await tx.gamerMatchSession.update({
      where: { id: match.id },
      data: { status: "VERIFIED", resolution: "MATCHED_SUBMISSIONS", resolvedAt: new Date() },
    });
    submitting = repository.saveSubmission(
      submissionInput(
        match.id,
        "CHALLENGED",
        gamerMatchProofObjectKey({
          matchId: match.id,
          side: "CHALLENGED",
          evidenceId: randomUUID(),
        }),
      ),
    );
    await waitUntilBlockedOnLock();
  });

  assert.equal(await submitting, null);
  const after = await db.gamerMatchSession.findUniqueOrThrow({ where: { id: match.id } });
  assert.equal(after.status, "VERIFIED");
  const submissions = await db.gamerMatchSubmission.count({ where: { matchSessionId: match.id } });
  assert.equal(submissions, 0);
});

test("concurrent replacement proofs leave one referenced key and schedule the other for cleanup", async () => {
  await cleanup();
  const match = await createMatch("concurrent-replace", { status: "IN_PROGRESS" });
  const first = gamerMatchProofObjectKey({
    matchId: match.id,
    side: "CHALLENGER",
    evidenceId: randomUUID(),
  });
  const second = gamerMatchProofObjectKey({
    matchId: match.id,
    side: "CHALLENGER",
    evidenceId: randomUUID(),
  });

  const results = await Promise.all([
    repository.saveSubmission(submissionInput(match.id, "CHALLENGER", first)),
    repository.saveSubmission(submissionInput(match.id, "CHALLENGER", second)),
  ]);
  assert.ok(
    results.every((result) => result !== null),
    "both attempts are open-state writes",
  );

  const row = await db.gamerMatchSubmission.findUniqueOrThrow({
    where: { matchSessionId_side: { matchSessionId: match.id, side: "CHALLENGER" } },
  });
  assert.ok([first, second].includes(row.proofObjectKey));
  const superseded = [first, second].filter((key) => key !== row.proofObjectKey);
  const cleanupEvents = await db.outboxEvent.findMany({
    where: { topic: GAMER_MATCH_PROOF_CLEANUP_TOPIC, aggregateId: match.id },
  });
  const scheduled = cleanupEvents.map(
    (event) => (event.payload as { objectKey: string }).objectKey,
  );
  assert.deepEqual(scheduled, superseded);
});

test("proof cleanup deletes only keys that no submission references", async () => {
  await cleanup();
  const match = await createMatch("cleanup-guard", { status: "PENDING_VERIFICATION" });
  const referenced = gamerMatchProofObjectKey({
    matchId: match.id,
    side: "CHALLENGER",
    evidenceId: randomUUID(),
  });
  const unreferenced = gamerMatchProofObjectKey({
    matchId: match.id,
    side: "CHALLENGER",
    evidenceId: randomUUID(),
  });
  await repository.saveSubmission(submissionInput(match.id, "CHALLENGER", referenced));

  const removed: string[] = [];
  const storage = {
    remove: async (key: string) => {
      removed.push(key);
    },
  } as unknown as ObjectStorage;
  const handle = createGamerMatchProofCleanupHandler(db, storage);
  const event = (objectKey: string) =>
    ({
      topic: GAMER_MATCH_PROOF_CLEANUP_TOPIC,
      payload: { matchId: match.id, objectKey },
    }) as unknown as Parameters<typeof handle>[0];

  await handle(event(referenced));
  assert.deepEqual(removed, [], "a key referenced by a submission is never deleted");

  await handle(event(unreferenced));
  assert.deepEqual(removed, [unreferenced]);

  await assert.rejects(
    handle(event(`gamer-match-proofs/${randomUUID()}/challenger/x`)),
    /outside the match proof namespace/,
  );
  assert.deepEqual(removed, [unreferenced], "keys outside the match namespace are refused");
});
