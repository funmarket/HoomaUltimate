import assert from "node:assert/strict";
import test from "node:test";
import {
  TEAM_OFFER_NOTIFICATION_TOPIC,
  userNotificationPageSchema,
} from "@hooma/contracts/notifications";
import { getDatabaseClient } from "@hooma/database";
import { UserNotificationService } from "../apps/api/src/modules/notifications/application/user-notification.service.js";
import { PrismaUserNotificationRepository } from "../apps/api/src/modules/notifications/infrastructure/prisma-user-notification.repository.js";
import { PrismaTeamLifecycleRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-lifecycle.repository.js";
import { createTeamOfferNotificationHandler } from "../apps/worker/src/notifications/team-offer-notification.js";

const db = getDatabaseClient();

test("Team offer notices target the invitee and authorized offering coach through inbox view 3", async () => {
  const [coach, player, outsider] = await Promise.all(
    Array.from({ length: 3 }, () => db.user.create({ data: {} })),
  );
  const team = await db.team.create({
    data: { slug: `offer-notice-${coach.id}`, name: "Offer notice", createdByUserId: coach.id },
  });
  const coachRole = await db.teamResponsibilityAssignment.create({
    data: { teamId: team.id, userId: coach.id, role: "COACH" },
  });
  const offers = new PrismaTeamLifecycleRepository(db);
  const inbox = new UserNotificationService(new PrismaUserNotificationRepository(db));
  const deliver = createTeamOfferNotificationHandler(db);
  const offerIds: string[] = [];
  const intents = (offerId: string) =>
    db.outboxEvent.findMany({
      where: { topic: TEAM_OFFER_NOTIFICATION_TOPIC, aggregateId: offerId },
      orderBy: { createdAt: "asc" },
    });

  try {
    const [offer, retry] = await Promise.all([
      offers.upsertPlayerOffer(team.id, player.id, coach.id, "private message"),
      offers.upsertPlayerOffer(team.id, player.id, coach.id, "private message edited"),
    ]);
    offerIds.push(offer.id);
    assert.equal(offer.id, retry.id);
    const events = await intents(offer.id);
    assert.equal(events.length, 1);
    assert.doesNotMatch(JSON.stringify(events[0]?.payload), /private message/);
    await deliver(events[0]!);
    await deliver(events[0]!);
    assert.equal((await inbox.listForRecipient(player.id, { view: "2" })).unreadCount, 0);
    assert.deepEqual(await inbox.markAllRead(player.id, "2"), { unreadCount: 0 });
    const fresh = userNotificationPageSchema.parse(
      await inbox.listForRecipient(player.id, { view: "3" }),
    );
    assert.equal(fresh.unreadCount, 1);
    assert.equal(fresh.items[0]?.type, "TEAM_OFFER_RECEIVED");
    assert.equal(fresh.items[0]?.actionHref, "/profile");
    assert.equal(fresh.items[0]?.contextId, undefined);

    assert.equal(await offers.acceptPlayerOffer(offer.id, outsider.id), null);
    assert.equal((await offers.acceptPlayerOffer(offer.id, player.id))?.status, "ACCEPTED");
    assert.equal(await offers.acceptPlayerOffer(offer.id, player.id), null);
    const response = (await intents(offer.id)).find((event) => event.id !== events[0]?.id);
    assert.ok(response);
    await deliver(response);
    await deliver(response);
    assert.deepEqual(
      (await inbox.listForRecipient(coach.id, { view: "3" })).items.map(({ type }) => type),
      ["TEAM_OFFER_ACCEPTED"],
    );
    assert.equal((await inbox.listForRecipient(outsider.id, { view: "3" })).unreadCount, 0);

    const declined = await offers.upsertPlayerOffer(team.id, outsider.id, coach.id, null);
    offerIds.push(declined.id);
    assert.equal((await offers.declinePlayerOffer(declined.id, outsider.id))?.status, "DECLINED");
    for (const event of await intents(declined.id)) await deliver(event);
    assert.ok(
      (await inbox.listForRecipient(coach.id, { view: "3" })).items.some(
        ({ type }) => type === "TEAM_OFFER_DECLINED",
      ),
    );
    assert.equal((await inbox.listForRecipient(outsider.id, { view: "3" })).unreadCount, 0);

    const laterOffer = await offers.upsertPlayerOffer(team.id, outsider.id, coach.id, null);
    const late = await intents(declined.id);
    assert.equal(laterOffer.id, declined.id);
    assert.equal(late.length, 3);
    await db.teamResponsibilityAssignment.update({
      where: { id: coachRole.id },
      data: { revokedAt: new Date() },
    });
    assert.equal((await offers.declinePlayerOffer(laterOffer.id, outsider.id))?.status, "DECLINED");
    assert.equal((await intents(laterOffer.id)).length, 3);
    for (const event of late) await deliver(event);
    assert.equal((await inbox.listForRecipient(outsider.id, { view: "3" })).unreadCount, 0);
  } finally {
    await db.outboxEvent.deleteMany({
      where: { topic: TEAM_OFFER_NOTIFICATION_TOPIC, aggregateId: { in: offerIds } },
    });
    await db.team.delete({ where: { id: team.id } });
    await db.user.deleteMany({ where: { id: { in: [coach.id, player.id, outsider.id] } } });
  }
});
