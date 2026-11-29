import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaFundraiserRepository } from "../apps/api/src/modules/fundraising/infrastructure/prisma-fundraising.repository.js";

const db = getDatabaseClient();
type CreateContributionResult = Awaited<
  ReturnType<PrismaFundraiserRepository["createContribution"]>
>;

function contributionFrom(result: CreateContributionResult) {
  if (!("contribution" in result)) assert.fail(`Expected contribution, received ${result.kind}`);
  return result.contribution;
}

test("Fundraising serializes idempotent contributions and audited status transitions in PostgreSQL", async () => {
  const repository = new PrismaFundraiserRepository(db);
  const users = await Promise.all([
    db.user.create({ data: {} }),
    db.user.create({ data: {} }),
    db.user.create({ data: {} }),
  ]);
  const [organizer, supporterA, supporterB] = users;
  const fundraiserIds: string[] = [];
  const baseTime = new Date("2026-11-29T14:00:00.000Z");

  try {
    const fundraiser = await repository.create(organizer.id, {
      publisher: {},
      audience: { scope: "PUBLIC" },
      category: "OTHER",
      title: "Fundraising PostgreSQL verification",
      summary: "Verify real PostgreSQL contribution and audit behavior.",
      description:
        "This campaign exists only for the Fundraising PostgreSQL integration verification.",
      goalAmountMinor: 2_000_000,
      currency: "TND",
    });
    fundraiserIds.push(fundraiser.id);

    const intentKey = randomUUID();
    const idempotentInput = {
      fundraiserId: fundraiser.id,
      supporterUserId: supporterA.id,
      method: "CASH" as const,
      amountMinor: 100,
      currency: "TND" as const,
      visibility: "PUBLIC" as const,
      idempotencyKey: intentKey,
      now: baseTime,
    };
    const duplicateIntents = await Promise.all([
      repository.createContribution(idempotentInput),
      repository.createContribution(idempotentInput),
    ]);
    const canonicalIntent = contributionFrom(duplicateIntents[0]);

    assert.deepEqual(duplicateIntents.map((result) => result.kind).sort(), ["CREATED", "EXISTING"]);
    assert.equal(contributionFrom(duplicateIntents[1]).id, canonicalIntent.id);
    assert.equal(
      await db.fundraiserContribution.count({
        where: {
          fundraiserId: fundraiser.id,
          supporterUserId: supporterA.id,
          idempotencyKey: intentKey,
        },
      }),
      1,
    );
    assert.equal(
      await db.fundraiserContributionEvent.count({ where: { contributionId: canonicalIntent.id } }),
      1,
    );
    assert.deepEqual(
      await repository
        .getPublic(fundraiser.id)
        .then((row) => [row?.raisedAmountMinor, row?.supporterCount]),
      [0, 0],
    );

    const duplicateConfirmations = await Promise.all([
      repository.transitionContribution(
        canonicalIntent.id,
        organizer.id,
        "CONFIRMED",
        "Cash received and checked",
        new Date(baseTime.getTime() + 1_000),
      ),
      repository.transitionContribution(
        canonicalIntent.id,
        organizer.id,
        "CONFIRMED",
        "Duplicate confirmation attempt",
        new Date(baseTime.getTime() + 2_000),
      ),
    ]);
    assert.deepEqual(duplicateConfirmations.map((result) => result.kind).sort(), [
      "INVALID_STATUS",
      "UPDATED",
    ]);
    const canonicalHistory = await db.fundraiserContributionEvent.findMany({
      where: { contributionId: canonicalIntent.id },
    });
    const createdEvent = canonicalHistory.find((event) => event.eventType === "CREATED");
    const confirmedEvent = canonicalHistory.find((event) => event.eventType === "CONFIRMED");
    assert.equal(createdEvent?.actorUserId, supporterA.id);
    assert.equal(createdEvent?.fromStatus, null);
    assert.equal(createdEvent?.toStatus, "PENDING");
    assert.equal(confirmedEvent?.actorUserId, organizer.id);
    assert.equal(confirmedEvent?.fromStatus, "PENDING");
    assert.equal(confirmedEvent?.toStatus, "CONFIRMED");
    assert.ok(
      ["Cash received and checked", "Duplicate confirmation attempt"].includes(
        confirmedEvent?.reason ?? "",
      ),
    );
    assert.deepEqual(
      await repository
        .getPublic(fundraiser.id)
        .then((row) => [row?.raisedAmountMinor, row?.supporterCount]),
      [100, 1],
    );

    const correctionIntent = await repository.createContribution({
      fundraiserId: fundraiser.id,
      supporterUserId: supporterB.id,
      method: "CASH",
      amountMinor: 700,
      currency: "TND",
      visibility: "ANONYMOUS",
      idempotencyKey: randomUUID(),
      now: new Date(baseTime.getTime() + 3_000),
    });
    const correctionContribution = contributionFrom(correctionIntent);

    const [concurrentConfirm, concurrentVoid] = await Promise.all([
      repository.transitionContribution(
        correctionContribution.id,
        organizer.id,
        "CONFIRMED",
        "Cash received",
        new Date(baseTime.getTime() + 4_000),
      ),
      repository.transitionContribution(
        correctionContribution.id,
        organizer.id,
        "VOIDED",
        "Receipt was reversed",
        new Date(baseTime.getTime() + 5_000),
      ),
    ]);
    assert.equal(concurrentVoid.kind, "UPDATED");
    assert.ok(concurrentConfirm.kind === "UPDATED" || concurrentConfirm.kind === "INVALID_STATUS");

    const correctionEvents = await db.fundraiserContributionEvent.findMany({
      where: { contributionId: correctionContribution.id },
      orderBy: { eventType: "asc" },
    });
    assert.equal(correctionEvents.filter((event) => event.eventType === "CREATED").length, 1);
    assert.equal(correctionEvents.filter((event) => event.eventType === "VOIDED").length, 1);
    assert.equal(
      correctionEvents.filter((event) => event.eventType === "CONFIRMED").length,
      Number(concurrentConfirm.kind === "UPDATED"),
    );
    assert.ok(
      correctionEvents.every(
        (event) => event.eventType === "CREATED" || event.actorUserId === organizer.id,
      ),
    );
    assert.equal(
      correctionEvents.find((event) => event.eventType === "VOIDED")?.reason,
      "Receipt was reversed",
    );
    assert.equal(
      correctionEvents.find((event) => event.eventType === "VOIDED")?.fromStatus,
      concurrentConfirm.kind === "UPDATED" ? "CONFIRMED" : "PENDING",
    );
    assert.equal(
      correctionEvents.find((event) => event.eventType === "VOIDED")?.toStatus,
      "VOIDED",
    );
    assert.deepEqual(
      await db.fundraiserContribution
        .findUniqueOrThrow({ where: { id: correctionContribution.id } })
        .then((row) => [row.status, row.voidedAt !== null]),
      ["VOIDED", true],
    );
    assert.deepEqual(
      await repository
        .getPublic(fundraiser.id)
        .then((row) => [row?.raisedAmountMinor, row?.supporterCount]),
      [100, 1],
    );

    const secondConfirmedIntent = await repository.createContribution({
      fundraiserId: fundraiser.id,
      supporterUserId: supporterA.id,
      method: "CASH",
      amountMinor: 250,
      currency: "TND",
      visibility: "PUBLIC",
      idempotencyKey: randomUUID(),
      now: new Date(baseTime.getTime() + 6_000),
    });
    const thirdConfirmedIntent = await repository.createContribution({
      fundraiserId: fundraiser.id,
      supporterUserId: supporterB.id,
      method: "CASH",
      amountMinor: 400,
      currency: "TND",
      visibility: "PUBLIC",
      idempotencyKey: randomUUID(),
      now: new Date(baseTime.getTime() + 7_000),
    });
    const pendingIntent = await repository.createContribution({
      fundraiserId: fundraiser.id,
      supporterUserId: supporterB.id,
      method: "CASH",
      amountMinor: 5_000,
      currency: "TND",
      visibility: "ANONYMOUS",
      idempotencyKey: randomUUID(),
      now: new Date(baseTime.getTime() + 8_000),
    });
    const secondConfirmedContribution = contributionFrom(secondConfirmedIntent);
    const thirdConfirmedContribution = contributionFrom(thirdConfirmedIntent);
    const pendingContribution = contributionFrom(pendingIntent);

    for (const intent of [secondConfirmedContribution, thirdConfirmedContribution]) {
      const result = await repository.transitionContribution(
        intent.id,
        organizer.id,
        "CONFIRMED",
        "Contribution verified",
        new Date(baseTime.getTime() + 9_000),
      );
      assert.equal(result.kind, "UPDATED");
    }

    const finalCampaign = await repository.getPublic(fundraiser.id);
    assert.equal(finalCampaign?.raisedAmountMinor, 750);
    assert.equal(finalCampaign?.supporterCount, 2);
    assert.deepEqual(
      (await repository.listConfirmedContributions(fundraiser.id))
        .map((item) => item.amountMinor)
        .sort((a, b) => a - b),
      [100, 250, 400],
    );
    assert.equal(
      await db.fundraiserContribution
        .findUniqueOrThrow({ where: { id: pendingContribution.id } })
        .then((row) => row.status),
      "PENDING",
    );
  } finally {
    try {
      if (fundraiserIds.length) {
        const contributions = await db.fundraiserContribution.findMany({
          where: { fundraiserId: { in: fundraiserIds } },
          select: { id: true },
        });
        const contributionIds = contributions.map((item) => item.id);
        if (contributionIds.length) {
          await db.fundraiserContributionEvent.deleteMany({
            where: { contributionId: { in: contributionIds } },
          });
          await db.fundraiserContribution.deleteMany({ where: { id: { in: contributionIds } } });
        }
        await db.fundraiser.deleteMany({ where: { id: { in: fundraiserIds } } });
      }
      await db.user.deleteMany({ where: { id: { in: users.map((user) => user.id) } } });
    } finally {
      await db.$disconnect();
    }
  }
});
