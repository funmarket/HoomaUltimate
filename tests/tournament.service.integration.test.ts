import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { TournamentService } from "../apps/api/src/modules/tournaments/application/tournament.service.js";
import { PrismaFixtureOfficiationGuard } from "../apps/api/src/modules/officiating/infrastructure/prisma-fixture-officiation-guard.js";
import { PrismaTournamentRepository } from "../apps/api/src/modules/tournaments/infrastructure/prisma-tournament.repository.js";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for Tournament tests");

const db = getDatabaseClient();

async function fixture(
  teamCount: number,
  maxTeams = 8,
  competition: "KNOCKOUT" | "LEAGUE" = "KNOCKOUT",
) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const organizer = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  const managers = await Promise.all(
    teamCount ? Array.from({ length: teamCount }, () => db.user.create({ data: {} })) : [],
  );
  const teams = await Promise.all(
    managers.map((manager, index) =>
      db.team.create({
        data: {
          slug: `tour-${suffix}-${index}`,
          name: `Team ${index + 1}`,
          createdByUserId: manager.id,
        },
      }),
    ),
  );
  const managerOf = new Map(teams.map((team, index) => [team.id, managers[index]?.id as string]));
  const hidden = new Set<string>();
  const service = new TournamentService(
    new PrismaTournamentRepository(db, new PrismaFixtureOfficiationGuard()),
    {
      canManageTeamEvents: async (teamId, userId) => managerOf.get(teamId) === userId,
      publicIdentities: async (teamIds) =>
        teams
          .filter((team) => teamIds.includes(team.id) && !hidden.has(team.id))
          .map((team) => ({ id: team.id, name: team.name, badgeUrl: null })),
    },
  );
  const tournament = await service.create(organizer.id, {
    name: `Cup ${suffix}`,
    format: "FIVE_V_FIVE",
    competition,
    maxTeams,
    timezone: "Africa/Tunis",
  });
  return {
    service,
    hidden,
    managerOf,
    organizer,
    outsider,
    managers,
    teams,
    tournament,
    async cleanup() {
      await db.tournament.delete({ where: { id: tournament.id } });
      await db.team.deleteMany({ where: { id: { in: teams.map((team) => team.id) } } });
      await db.user.deleteMany({
        where: { id: { in: [organizer.id, outsider.id, ...managers.map((m) => m.id)] } },
      });
    },
  };
}

test("Registration is manager-only and organizer-decided; capacity and privacy hold", async () => {
  const f = await fixture(3, 2);
  try {
    const [t1, t2, t3] = f.teams as [
      (typeof f.teams)[number],
      (typeof f.teams)[number],
      (typeof f.teams)[number],
    ];
    await assert.rejects(f.service.register(f.outsider.id, f.tournament.id, t1.id), {
      code: "TOURNAMENT_TEAM_MANAGER_REQUIRED",
    });
    const e1 = await f.service.register(f.managers[0]!.id, f.tournament.id, t1.id);
    assert.equal(e1.status, "PENDING");
    assert.equal((await f.service.register(f.managers[0]!.id, f.tournament.id, t1.id)).id, e1.id);
    const e2 = await f.service.register(f.managers[1]!.id, f.tournament.id, t2.id);
    const e3 = await f.service.register(f.managers[2]!.id, f.tournament.id, t3.id);

    await assert.rejects(f.service.decide(f.managers[0]!.id, f.tournament.id, e1.id, "ACCEPTED"), {
      code: "TOURNAMENT_FORBIDDEN",
    });
    await f.service.decide(f.organizer.id, f.tournament.id, e1.id, "ACCEPTED");
    await f.service.decide(f.organizer.id, f.tournament.id, e2.id, "ACCEPTED");
    await assert.rejects(f.service.decide(f.organizer.id, f.tournament.id, e3.id, "ACCEPTED"), {
      code: "TOURNAMENT_FULL",
    });
    await f.service.decide(f.organizer.id, f.tournament.id, e3.id, "REJECTED");

    // Public view: accepted entries only. The rejected team's manager sees their own entry; the organizer sees all.
    assert.equal((await f.service.detail(f.outsider.id, f.tournament.id)).entries.length, 2);
    assert.equal((await f.service.detail(f.managers[2]!.id, f.tournament.id)).entries.length, 3);
    const organizerView = await f.service.detail(f.organizer.id, f.tournament.id);
    assert.equal(organizerView.isOrganizer, true);
    assert.equal(organizerView.acceptedTeams, 2);
    await assert.rejects(f.service.register(f.managers[2]!.id, f.tournament.id, t3.id), {
      code: "TOURNAMENT_ENTRY_EXISTS",
    });

    // A withdrawn entry may re-enter while registration is open.
    await f.service.withdraw(f.managers[1]!.id, f.tournament.id, e2.id);
    assert.equal(
      (await f.service.register(f.managers[1]!.id, f.tournament.id, t2.id)).status,
      "PENDING",
    );
  } finally {
    await f.cleanup();
  }
});

test("Start seeds a bracket, results advance winners, and the final names the champion", async () => {
  const f = await fixture(3);
  try {
    const entries = [];
    for (const [index, team] of f.teams.entries()) {
      const entry = await f.service.register(f.managers[index]!.id, f.tournament.id, team.id);
      entries.push(entry);
    }
    await assert.rejects(f.service.start(f.organizer.id, f.tournament.id, {}), {
      code: "TOURNAMENT_PENDING_ENTRIES",
    });
    for (const entry of entries)
      await f.service.decide(f.organizer.id, f.tournament.id, entry.id, "ACCEPTED");
    await assert.rejects(
      f.service.start(f.organizer.id, f.tournament.id, { seedOrder: [entries[0]!.id] }),
      { code: "TOURNAMENT_SEED_ORDER_INVALID" },
    );
    const started = await f.service.start(f.organizer.id, f.tournament.id, {
      seedOrder: [entries[2]!.id, entries[0]!.id, entries[1]!.id],
    });
    assert.equal(started.status, "IN_PROGRESS");
    // Three teams: four slots, one bye for the top seed; two matches in round one-to-final = 3 matches.
    assert.equal(started.matches.length, 3);
    const semi = started.matches.find((m) => m.round === 1 && m.homeEntryId && m.awayEntryId)!;
    const final = started.matches.find((m) => m.round === 2)!;
    assert.equal(final.homeEntryId, entries[2]!.id, "the top seed's bye is already in the final");
    await assert.rejects(
      f.service.recordResult(f.organizer.id, f.tournament.id, final.id, {
        homeScore: 1,
        awayScore: 0,
      }),
      {
        code: "TOURNAMENT_MATCH_NOT_READY",
      },
    );
    await assert.rejects(
      f.service.recordResult(f.managers[0]!.id, f.tournament.id, semi.id, {
        homeScore: 1,
        awayScore: 0,
      }),
      { code: "TOURNAMENT_FORBIDDEN" },
    );
    await assert.rejects(
      f.service.recordResult(f.organizer.id, f.tournament.id, semi.id, {
        homeScore: 2,
        awayScore: 2,
      }),
      { code: "TOURNAMENT_RESULT_INVALID" },
    );
    const scheduled = await f.service.schedule(f.organizer.id, f.tournament.id, semi.id, {
      scheduledAt: "2027-03-01T18:00:00.000Z",
      venueLabel: "Field 2",
    });
    assert.equal(scheduled.venueLabel, "Field 2");

    const done = await f.service.recordResult(f.organizer.id, f.tournament.id, semi.id, {
      homeScore: 2,
      awayScore: 2,
      homePenalties: 5,
      awayPenalties: 4,
    });
    assert.equal(done.winnerEntryId, semi.homeEntryId);
    // Idempotent repeat; a different result is never accepted over a recorded one.
    assert.equal(
      (
        await f.service.recordResult(f.organizer.id, f.tournament.id, semi.id, {
          homeScore: 2,
          awayScore: 2,
          homePenalties: 5,
          awayPenalties: 4,
        })
      ).id,
      semi.id,
    );
    await assert.rejects(
      f.service.recordResult(f.organizer.id, f.tournament.id, semi.id, {
        homeScore: 3,
        awayScore: 0,
      }),
      { code: "TOURNAMENT_MATCH_RESULT_RECORDED" },
    );
    await assert.rejects(
      f.service.schedule(f.organizer.id, f.tournament.id, semi.id, { venueLabel: "x" }),
      {
        code: "TOURNAMENT_MATCH_RESULT_RECORDED",
      },
    );
    await assert.rejects(f.service.withdraw(f.organizer.id, f.tournament.id, entries[0]!.id), {
      code: "TOURNAMENT_NOT_OPEN",
    });

    const readyFinal = (await f.service.detail(f.organizer.id, f.tournament.id)).matches.find(
      (m) => m.round === 2,
    )!;
    assert.ok(readyFinal.homeEntryId && readyFinal.awayEntryId);
    await f.service.recordResult(f.organizer.id, f.tournament.id, final.id, {
      homeScore: 0,
      awayScore: 1,
    });
    const finished = await f.service.detail(f.organizer.id, f.tournament.id);
    assert.equal(finished.status, "COMPLETED");
    assert.equal(finished.championEntryId, readyFinal.awayEntryId);
    await assert.rejects(f.service.cancel(f.organizer.id, f.tournament.id), {
      code: "TOURNAMENT_NOT_CANCELLABLE",
    });
  } finally {
    await f.cleanup();
  }
});

test("The organizer can cancel an open tournament and cancelling is idempotent", async () => {
  const f = await fixture(0);
  try {
    await assert.rejects(f.service.cancel(f.outsider.id, f.tournament.id), {
      code: "TOURNAMENT_FORBIDDEN",
    });
    await f.service.cancel(f.organizer.id, f.tournament.id);
    await f.service.cancel(f.organizer.id, f.tournament.id);
    assert.equal((await f.service.detail(f.outsider.id, f.tournament.id)).status, "CANCELLED");
    await assert.rejects(f.service.start(f.organizer.id, f.tournament.id, {}), {
      code: "TOURNAMENT_NOT_OPEN",
    });
  } finally {
    await f.cleanup();
  }
});

test("A Team that stops being public keeps its entry; any Team manager sees and can withdraw it", async () => {
  const f = await fixture(2);
  try {
    const [t1, t2] = f.teams as [(typeof f.teams)[number], (typeof f.teams)[number]];
    const e1 = await f.service.register(f.managers[0]!.id, f.tournament.id, t1.id);
    await f.service.register(f.managers[1]!.id, f.tournament.id, t2.id);
    await f.service.decide(f.organizer.id, f.tournament.id, e1.id, "ACCEPTED");

    f.hidden.add(t1.id);
    const asOutsider = await f.service.detail(f.outsider.id, f.tournament.id);
    const kept = asOutsider.entries.find((entry) => entry.id === e1.id);
    assert.equal(kept?.team, null, "history survives without exposing or inventing the Team");
    assert.equal(kept?.canWithdraw, false);

    // A manager who did not register the entry still sees and may withdraw their Team's request.
    f.managerOf.set(t2.id, f.outsider.id);
    const other = await f.service.detail(f.outsider.id, f.tournament.id);
    const view = other.entries.find((entry) => entry.team?.id === t2.id);
    assert.equal(view?.status, "PENDING");
    assert.equal(view?.canWithdraw, true);
    const withdrawn = await f.service.withdraw(f.outsider.id, f.tournament.id, view!.id);
    assert.equal(withdrawn.status, "WITHDRAWN");
  } finally {
    await f.cleanup();
  }
});

test("A result can be corrected with a reason; the original stays and downstream consequences are guarded", async () => {
  const f = await fixture(3);
  try {
    const entries = [];
    for (const [index, team] of f.teams.entries()) {
      entries.push(await f.service.register(f.managers[index]!.id, f.tournament.id, team.id));
    }
    for (const entry of entries)
      await f.service.decide(f.organizer.id, f.tournament.id, entry.id, "ACCEPTED");
    const started = await f.service.start(f.organizer.id, f.tournament.id, {
      seedOrder: [entries[2]!.id, entries[0]!.id, entries[1]!.id],
    });
    const semi = started.matches.find((m) => m.round === 1 && m.homeEntryId && m.awayEntryId)!;
    const final = started.matches.find((m) => m.round === 2)!;
    const win = { homeScore: 2, awayScore: 0 };
    const correction = { homeScore: 0, awayScore: 3, reason: "Scorers were swapped" };

    await assert.rejects(
      f.service.correctResult(f.organizer.id, f.tournament.id, semi.id, correction),
      {
        code: "TOURNAMENT_MATCH_NOT_COMPLETED",
      },
    );
    await f.service.recordResult(f.organizer.id, f.tournament.id, semi.id, win);
    await assert.rejects(
      f.service.correctResult(f.managers[0]!.id, f.tournament.id, semi.id, correction),
      { code: "TOURNAMENT_FORBIDDEN" },
    );

    // Same score again is a no-op; a corrected score flips the winner and moves it into the final.
    const same = await f.service.correctResult(f.organizer.id, f.tournament.id, semi.id, {
      ...win,
      reason: "Checked again",
    });
    assert.equal(same.resultRevisions, 1);
    const corrected = await f.service.correctResult(
      f.organizer.id,
      f.tournament.id,
      semi.id,
      correction,
    );
    assert.equal(corrected.winnerEntryId, semi.awayEntryId);
    assert.equal(corrected.resultRevisions, 2);
    assert.equal(corrected.resultSource, "MANUAL");
    const afterFlip = (await f.service.detail(f.organizer.id, f.tournament.id)).matches.find(
      (m) => m.id === final.id,
    )!;
    assert.equal(afterFlip.awayEntryId, semi.awayEntryId);

    const history = await f.service.resultHistory(f.tournament.id, semi.id);
    assert.deepEqual(
      history.map((r) => [r.revision, r.homeScore, r.awayScore, r.reason, r.source]),
      [
        [1, 2, 0, null, "MANUAL"],
        [2, 0, 3, "Scorers were swapped", "MANUAL"],
      ],
    );

    // Once the final has a result, flipping the semi-final winner is blocked; the final can be corrected.
    await f.service.recordResult(f.organizer.id, f.tournament.id, final.id, win);
    await assert.rejects(
      f.service.correctResult(f.organizer.id, f.tournament.id, semi.id, {
        ...win,
        reason: "Flip back",
      }),
      { code: "TOURNAMENT_CORRECTION_BLOCKED" },
    );
    const champion = await f.service.correctResult(f.organizer.id, f.tournament.id, final.id, {
      homeScore: 0,
      awayScore: 1,
      reason: "Final was won by the away side",
    });
    assert.equal(champion.winnerEntryId, semi.awayEntryId);
    const detail = await f.service.detail(f.organizer.id, f.tournament.id);
    assert.equal(detail.status, "COMPLETED");
    assert.equal(detail.championEntryId, semi.awayEntryId);
  } finally {
    await f.cleanup();
  }
});

test("Results recorded before revisions keep their original, with no invented recorder, and survive recorder deletion", async () => {
  const f = await fixture(2);
  try {
    const entries = [];
    for (const [index, team] of f.teams.entries()) {
      entries.push(await f.service.register(f.managers[index]!.id, f.tournament.id, team.id));
    }
    for (const entry of entries)
      await f.service.decide(f.organizer.id, f.tournament.id, entry.id, "ACCEPTED");
    const started = await f.service.start(f.organizer.id, f.tournament.id, {});
    const final = started.matches.find((m) => m.round === 1)!;
    await f.service.recordResult(f.organizer.id, f.tournament.id, final.id, {
      homeScore: 2,
      awayScore: 1,
    });

    // Reproduce a match recorded before the revision table existed, then run the migration's backfill.
    await db.tournamentMatchResultRevision.deleteMany({ where: { matchId: final.id } });
    const migration = await readFile(
      new URL(
        "../packages/database/prisma/migrations/20261212220000_tournament_result_revisions/migration.sql",
        import.meta.url,
      ),
      "utf8",
    );
    // Replay the backfill for this one match only: the migration runs once on pre-revision data, and other matches
    // in this fixture already have their revision 1.
    const backfill = migration
      .slice(migration.indexOf("INSERT INTO"))
      .replace(
        'WHERE "winnerEntryId" IS NOT NULL',
        `WHERE "id" = '${final.id}' AND "winnerEntryId" IS NOT NULL`,
      );
    await db.$executeRawUnsafe(backfill);
    const [original] = await db.tournamentMatchResultRevision.findMany({
      where: { matchId: final.id },
    });
    assert.equal(original?.revision, 1);
    assert.equal(original?.recordedByUserId, null, "no historical recorder is fabricated");
    assert.equal(original?.reason, null);

    const corrected = await f.service.correctResult(f.organizer.id, f.tournament.id, final.id, {
      homeScore: 1,
      awayScore: 2,
      reason: "Away side scored last",
    });
    assert.equal(corrected.resultRevisions, 2);

    // Deleting the recorder's account keeps the history; only the identity is released.
    const recorder = await db.user.create({ data: {} });
    await db.tournamentMatchResultRevision.updateMany({
      where: { matchId: final.id, revision: 2 },
      data: { recordedByUserId: recorder.id },
    });
    await db.user.delete({ where: { id: recorder.id } });
    const history = await f.service.resultHistory(f.tournament.id, final.id);
    assert.deepEqual(
      history.map((h) => h.revision),
      [1, 2],
    );
  } finally {
    await f.cleanup();
  }
});

test("A draw is previewed read-only; start refuses a field that changed after the preview and draws the current one once", async () => {
  const f = await fixture(4);
  try {
    const entries = [];
    for (const [index, team] of f.teams.entries()) {
      entries.push(await f.service.register(f.managers[index]!.id, f.tournament.id, team.id));
    }
    const [e1, e2, e3, e4] = entries as [
      (typeof entries)[number],
      (typeof entries)[number],
      (typeof entries)[number],
      (typeof entries)[number],
    ];
    await assert.rejects(f.service.drawPreview(f.managers[0]!.id, f.tournament.id, {}), {
      code: "TOURNAMENT_FORBIDDEN",
    });
    for (const entry of [e1, e2, e3]) {
      await f.service.decide(f.organizer.id, f.tournament.id, entry.id, "ACCEPTED");
    }
    // One entry is still pending: the preview shows the draw, but start stays blocked.
    const withPending = await f.service.drawPreview(f.organizer.id, f.tournament.id, {});
    assert.equal(withPending.canStart, false);
    assert.equal(withPending.pendingEntries, 1);
    assert.equal(withPending.seeds.length, 3);
    assert.equal(withPending.playedMatches, 2, "three teams play two matches");
    assert.equal(withPending.byes, 1, "the top seed has the bye");
    await assert.rejects(
      f.service.drawPreview(f.organizer.id, f.tournament.id, { seedOrder: [e1.id, e2.id] }),
      { code: "TOURNAMENT_SEED_ORDER_INVALID" },
    );
    // Preview writes nothing: no fixtures and no seeds yet.
    const beforeStart = await f.service.detail(f.organizer.id, f.tournament.id);
    assert.equal(beforeStart.status, "REGISTRATION_OPEN");
    assert.equal(beforeStart.matches.length, 0);
    assert.ok(beforeStart.entries.every((entry) => entry.seed === null));

    await f.service.decide(f.organizer.id, f.tournament.id, e4.id, "ACCEPTED");
    const previewed = await f.service.drawPreview(f.organizer.id, f.tournament.id, {});
    assert.equal(previewed.canStart, true);
    assert.equal(previewed.playedMatches, 3, "four teams play three matches");
    assert.equal(previewed.byes, 0);
    assert.deepEqual(
      previewed.seeds.map((seed) => seed.entryId),
      [e1.id, e2.id, e3.id, e4.id],
      "unseeded preview follows registration order, as start does",
    );

    // The field changes after the preview: a withdrawal is refused with the stale code, and nothing starts.
    await f.service.withdraw(f.managers[3]!.id, f.tournament.id, e4.id);
    await assert.rejects(
      f.service.start(f.organizer.id, f.tournament.id, {
        seedOrder: previewed.seeds.map((seed) => seed.entryId),
        fieldFingerprint: previewed.fieldFingerprint,
      }),
      { code: "TOURNAMENT_DRAW_STALE" },
    );
    const stillOpen = await f.service.detail(f.organizer.id, f.tournament.id);
    assert.equal(stillOpen.status, "REGISTRATION_OPEN");
    assert.equal(stillOpen.matches.length, 0);

    // A fresh preview of the current field starts exactly that draw, once.
    const fresh = await f.service.drawPreview(f.organizer.id, f.tournament.id, {});
    assert.notEqual(fresh.fieldFingerprint, previewed.fieldFingerprint);
    const started = await f.service.start(f.organizer.id, f.tournament.id, {
      seedOrder: fresh.seeds.map((seed) => seed.entryId),
      fieldFingerprint: fresh.fieldFingerprint,
    });
    assert.equal(started.status, "IN_PROGRESS");
    assert.equal(started.matches.length, 3);
    await assert.rejects(f.service.start(f.organizer.id, f.tournament.id, {}), {
      code: "TOURNAMENT_NOT_OPEN",
    });
    await assert.rejects(f.service.drawPreview(f.organizer.id, f.tournament.id, {}), {
      code: "TOURNAMENT_NOT_OPEN",
    });
    const after = await f.service.detail(f.organizer.id, f.tournament.id);
    assert.equal(after.matches.length, 3, "a retried start does not duplicate the draw");
  } finally {
    await f.cleanup();
  }
});

test("The coaching board is open only to a coach of an accepted entry and shows only official facts", async () => {
  const f = await fixture(5, 8);
  try {
    const [t1, t2, t3, t4, t5] = f.teams as [
      (typeof f.teams)[number],
      (typeof f.teams)[number],
      (typeof f.teams)[number],
      (typeof f.teams)[number],
      (typeof f.teams)[number],
    ];
    const e = [] as string[];
    for (const [index, team] of [t1, t2, t3, t4, t5].entries()) {
      e.push((await f.service.register(f.managers[index]!.id, f.tournament.id, team.id)).id);
    }
    for (const id of e.slice(0, 4))
      await f.service.decide(f.organizer.id, f.tournament.id, id, "ACCEPTED");
    // The fifth entry stays pending: it has no board, and a non-coach must not learn that it exists as a board.
    await assert.rejects(f.service.coachingBoard(f.managers[4]!.id, f.tournament.id, e[4]!), {
      code: "TOURNAMENT_ENTRY_NOT_FOUND",
    });
    await assert.rejects(f.service.coachingBoard(f.outsider.id, f.tournament.id, e[0]!), {
      code: "TOURNAMENT_TEAM_MANAGER_REQUIRED",
    });
    await f.service.decide(f.organizer.id, f.tournament.id, e[4]!, "REJECTED");
    await f.service.start(f.organizer.id, f.tournament.id, {});

    const detail = await f.service.detail(f.managers[0]!.id, f.tournament.id);
    const own = detail.entries.find((entry) => entry.id === e[0]);
    const other = detail.entries.find((entry) => entry.id === e[1]);
    assert.equal(
      own?.canCoach,
      true,
      "a coach sees the coaching board on their own accepted entry",
    );
    assert.equal(other?.canCoach, false, "no coaching board is offered for another team");
    const organizerView = await f.service.detail(f.organizer.id, f.tournament.id);
    assert.equal(
      organizerView.entries.find((entry) => entry.id === e[0])?.canCoach,
      false,
      "the organizer role alone does not open a coaching board",
    );

    // The coach's own first-round fixture: record a home win, so the coach's side is either the winner or the loser.
    const own1 = detail.matches.find(
      (match) =>
        match.round === 1 && (match.homeEntryId === own!.id || match.awayEntryId === own!.id),
    )!;
    const ownIsHome = own1.homeEntryId === own!.id;
    await f.service.recordResult(f.organizer.id, f.tournament.id, own1.id, {
      homeScore: 2,
      awayScore: 1,
    });
    const board = await f.service.coachingBoard(f.managers[0]!.id, f.tournament.id, own!.id);
    assert.equal(board.entry.id, own!.id);
    assert.equal(board.tournament.id, f.tournament.id);
    assert.equal(board.results.length, 1);
    const [result] = board.results;
    assert.equal(result!.matchId, own1.id);
    // Scores are shown from the coach's own side: 2-1 for a home side that won, 1-2 for an away side that lost.
    assert.deepEqual(
      [result!.outcome, result!.scoreFor, result!.scoreAgainst],
      ownIsHome ? ["WON", 2, 1] : ["LOST", 1, 2],
    );
    if (ownIsHome) {
      // A winner's next fixture is the final, whose opponent is not decided yet: shown as null, never invented.
      assert.equal(board.nextFixture?.round, 2);
      assert.equal(board.nextFixture?.opponent, null);
      assert.equal(board.nextFixture?.scoreFor, null);
    } else {
      assert.equal(board.nextFixture, null, "an eliminated side has no next fixture");
    }
  } finally {
    await f.cleanup();
  }
});

test("A Team's competition archive is coach-only and counts only its own official results", async () => {
  const f = await fixture(2, 4);
  try {
    const [t1, t2] = f.teams as [(typeof f.teams)[number], (typeof f.teams)[number]];
    const e1 = await f.service.register(f.managers[0]!.id, f.tournament.id, t1.id);
    const e2 = await f.service.register(f.managers[1]!.id, f.tournament.id, t2.id);
    await f.service.decide(f.organizer.id, f.tournament.id, e1.id, "ACCEPTED");
    await f.service.decide(f.organizer.id, f.tournament.id, e2.id, "ACCEPTED");
    await f.service.start(f.organizer.id, f.tournament.id, {});
    const detail = await f.service.detail(f.organizer.id, f.tournament.id);
    const final = detail.matches.find((match) => match.round === 1)!;
    await f.service.recordResult(f.organizer.id, f.tournament.id, final.id, {
      homeScore: 1,
      awayScore: 0,
    });

    await assert.rejects(f.service.teamHistory(f.outsider.id, t1.id), {
      code: "TOURNAMENT_TEAM_MANAGER_REQUIRED",
    });
    const archive = await f.service.teamHistory(f.managers[0]!.id, t1.id);
    assert.equal(archive.items.length, 1);
    const [item] = archive.items;
    assert.equal(item!.tournamentId, f.tournament.id);
    assert.equal(item!.entryId, e1.id);
    assert.equal(item!.played, 1);
    assert.equal(item!.wins, final.homeEntryId === e1.id ? 1 : 0);
    // The other Team's entry is not part of this Team's archive.
    assert.equal(
      archive.items.some((entry) => entry.entryId === e2.id),
      false,
    );
  } finally {
    await f.cleanup();
  }
});

test("Team statistics: organizer and the fixture's coaches read confirmed facts only; others are refused", async () => {
  const f = await fixture(4, 4);
  try {
    const entryIds: string[] = [];
    for (const [index, team] of f.teams.entries()) {
      const entry = await f.service.register(f.managers[index]!.id, f.tournament.id, team.id);
      await f.service.decide(f.organizer.id, f.tournament.id, entry.id, "ACCEPTED");
      entryIds.push(entry.id);
    }
    await f.service.start(f.organizer.id, f.tournament.id, {});
    const detail = await f.service.detail(f.organizer.id, f.tournament.id);
    const match = detail.matches.find((m) => m.homeEntryId && m.awayEntryId)!;
    const fixtureTeamIds = [match.homeEntryId, match.awayEntryId].map(
      (entryId) => f.teams[entryIds.indexOf(entryId as string)]!.id,
    );
    const homeCoach = f.managers[entryIds.indexOf(match.homeEntryId as string)]!;
    const awayCoach = f.managers[entryIds.indexOf(match.awayEntryId as string)]!;
    const outsideIndex = f.teams.findIndex((team) => !fixtureTeamIds.includes(team.id));
    const outsideCoach = f.managers[outsideIndex]!;

    // Before any confirmed report the fixture is untracked: no REFEREE row, no player rows.
    const before = await f.service.teamFacts(f.organizer.id, f.tournament.id, match.id);
    assert.equal(before.tracked, false);
    assert.deepEqual(before.players, []);
    const publicBefore = await f.service.viewerTeamStats(f.outsider.id, f.tournament.id, match.id);
    assert.equal(publicBefore.tracked, false);
    assert.equal(publicBefore.home, null);
    assert.equal(publicBefore.away, null);

    // Official confirmation: a REFEREE row and rows for the players who featured. A player with no row did not feature.
    const featured = homeCoach.id;
    const confirmedZero = awayCoach.id;
    await f.service.applyOfficialResult({
      tournamentId: f.tournament.id,
      matchId: match.id,
      result: { homeScore: 2, awayScore: 1 },
      reportRef: "report-team-facts",
      recordedByUserId: f.organizer.id,
      facts: [
        {
          userId: f.organizer.id,
          role: "REFEREE",
          teamEntryId: null,
          appearance: false,
          goals: 0,
          yellowCards: 0,
          redCards: 0,
          fouls: 0,
        },
        {
          userId: featured,
          role: "PLAYER",
          teamEntryId: match.homeEntryId,
          appearance: true,
          goals: 2,
          assists: 1,
          yellowCards: 1,
          redCards: 0,
          fouls: 3,
        },
        {
          userId: confirmedZero,
          role: "PLAYER",
          teamEntryId: match.awayEntryId,
          appearance: true,
          goals: 0,
          assists: 0,
          yellowCards: 0,
          redCards: 0,
          fouls: 0,
        },
      ],
    });

    // The organizer and each fixture coach read the same confirmed projection.
    for (const reader of [f.organizer, homeCoach, awayCoach]) {
      const facts = await f.service.teamFacts(reader.id, f.tournament.id, match.id);
      assert.equal(facts.tracked, true, "a confirmed report makes the fixture tracked");
      assert.equal(facts.players.length, 2, "only the two confirmed players have rows");
      const withFouls = facts.players.find((p) => p.userId === featured)!;
      assert.equal(withFouls.fouls, 3);
      assert.equal(withFouls.goals, 2);
      const zero = facts.players.find((p) => p.userId === confirmedZero)!;
      assert.equal(zero.fouls, 0, "a row with fouls 0 is a confirmed zero");
      assert.ok(
        !facts.players.some((p) => p.userId === outsideCoach.id),
        "a player with no row did not feature and is absent",
      );
    }

    // Ordinary viewers receive a server-aggregated projection, without player identifiers or row access.
    const viewerStats = await f.service.viewerTeamStats(f.outsider.id, f.tournament.id, match.id);
    assert.equal(viewerStats.tracked, true);
    assert.deepEqual(viewerStats.home, {
      appearances: 1,
      goals: 2,
      assists: 1,
      yellowCards: 1,
      redCards: 0,
      fouls: 3,
      substitutions: null,
    });
    assert.deepEqual(viewerStats.away, {
      appearances: 1,
      goals: 0,
      assists: 0,
      yellowCards: 0,
      redCards: 0,
      fouls: 0,
      substitutions: null,
    });
    assert.equal(JSON.stringify(viewerStats).includes("userId"), false);
    assert.equal("players" in viewerStats, false);

    // Access is restricted: a coach outside the fixture and a bystander are refused from the individual facts endpoint.
    await assert.rejects(f.service.teamFacts(outsideCoach.id, f.tournament.id, match.id), {
      code: "TOURNAMENT_FORBIDDEN",
    });
    await assert.rejects(f.service.teamFacts(f.outsider.id, f.tournament.id, match.id), {
      code: "TOURNAMENT_FORBIDDEN",
    });
  } finally {
    await f.cleanup();
  }
});

test("A League is a round robin with official draws, a derived table and a champion only when it is clear", async () => {
  const f = await fixture(4, 4, "LEAGUE");
  try {
    const entryIds: string[] = [];
    for (const [index, team] of f.teams.entries()) {
      const entry = await f.service.register(f.managers[index]!.id, f.tournament.id, team.id);
      await f.service.decide(f.organizer.id, f.tournament.id, entry.id, "ACCEPTED");
      entryIds.push(entry.id);
    }
    const preview = await f.service.drawPreview(f.organizer.id, f.tournament.id, {});
    assert.equal(preview.playedMatches, 6, "four Teams play six fixtures");
    assert.equal(preview.rounds, 3, "over three matchdays");
    assert.equal(preview.byes, 0, "a round robin has no byes");

    assert.equal(
      await db.tournamentMatch.count({ where: { tournamentId: f.tournament.id } }),
      0,
      "drawing a League preview must not persist fixtures",
    );
    await f.service.start(f.organizer.id, f.tournament.id, {
      seedOrder: preview.seeds.map((seed) => seed.entryId),
      fieldFingerprint: preview.fieldFingerprint,
    });
    let detail = await f.service.detail(f.organizer.id, f.tournament.id);
    assert.equal(detail.competition, "LEAGUE");
    assert.equal(detail.matches.length, 6);
    assert.deepEqual(
      [...new Set(detail.matches.map((m) => m.round))].sort(),
      [1, 2, 3],
      "matchdays are the rounds",
    );
    assert.equal(detail.standings.length, 4, "every Team has a table row before any result");
    assert.ok(detail.matches.every((m) => m.winnerEntryId === null && m.completedAt === null));

    // A level score is a confirmed draw; a league has no shootout to decide it.
    const first = detail.matches[0]!;
    await assert.rejects(
      f.service.recordResult(f.organizer.id, f.tournament.id, first.id, {
        homeScore: 1,
        awayScore: 1,
        homePenalties: 3,
        awayPenalties: 2,
      }),
      { code: "TOURNAMENT_RESULT_INVALID" },
    );
    const draw = await f.service.recordResult(f.organizer.id, f.tournament.id, first.id, {
      homeScore: 1,
      awayScore: 1,
    });
    assert.equal(draw.winnerEntryId, null, "the draw has no winner");
    assert.notEqual(draw.completedAt, null, "and it is an official result");

    // The leader wins every fixture it plays; every other fixture is a goalless draw.
    const leaderEntry = entryIds[0]!;
    for (const m of detail.matches.slice(1)) {
      const home = m.homeEntryId === leaderEntry ? 1 : 0;
      const away = m.awayEntryId === leaderEntry ? 1 : 0;
      await f.service.recordResult(f.organizer.id, f.tournament.id, m.id, {
        homeScore: home,
        awayScore: away,
      });
    }
    detail = await f.service.detail(f.organizer.id, f.tournament.id);
    assert.equal(detail.status, "COMPLETED", "every fixture has a result");

    // Points are recomputed from the official matches, not trusted from the table.
    const pointsOf = (matches: typeof detail.matches, entryId: string) =>
      matches.reduce((pts, m) => {
        if (!m.completedAt || m.homeScore === null || m.awayScore === null) return pts;
        const home = m.homeEntryId === entryId;
        if (!home && m.awayEntryId !== entryId) return pts;
        const mine = home ? m.homeScore : m.awayScore;
        const theirs = home ? m.awayScore : m.homeScore;
        return pts + (mine > theirs ? 3 : mine === theirs ? 1 : 0);
      }, 0);
    for (const row of detail.standings) {
      assert.equal(
        row.points,
        pointsOf(detail.matches, row.entryId),
        "points come from official results",
      );
    }
    assert.equal(detail.standings[0]!.entryId, leaderEntry, "the leader ranks first");
    assert.equal(detail.standings[0]!.rank, 1);
    assert.equal(detail.championEntryId, leaderEntry, "one Team stands alone at the top");

    // A correction recomputes the table once, keeps the revision history, and records the reason.
    const leaderWin = detail.matches.find(
      (m) => m.completedAt !== null && m.winnerEntryId === leaderEntry,
    )!;
    const corrected = await f.service.correctResult(f.organizer.id, f.tournament.id, leaderWin.id, {
      homeScore: 0,
      awayScore: 0,
      reason: "Goalless after review",
    });
    assert.equal(corrected.winnerEntryId, null, "the corrected fixture is a draw");
    assert.equal(corrected.resultRevisions, 2);
    const after = await f.service.detail(f.organizer.id, f.tournament.id);
    const leaderRow = after.standings.find((row) => row.entryId === leaderEntry)!;
    assert.equal(leaderRow.points, pointsOf(after.matches, leaderEntry));
    assert.equal(after.championEntryId, leaderEntry, "the leader still stands alone");

    // A knockout keeps its bracket and has no table.
    const knockout = await fixture(2, 2);
    try {
      const k = await knockout.service.detail(knockout.organizer.id, knockout.tournament.id);
      assert.deepEqual(k.standings, []);
      assert.equal(k.competition, "KNOCKOUT");
    } finally {
      await knockout.cleanup();
    }
  } finally {
    await f.cleanup();
  }
});

test("An official League result settles the table without advancing anyone: draw has no winner, facts are written once, replay is idempotent", async () => {
  const f = await fixture(4, 4, "LEAGUE");
  try {
    const entryIds: string[] = [];
    for (const [index, team] of f.teams.entries()) {
      const entry = await f.service.register(f.managers[index]!.id, f.tournament.id, team.id);
      await f.service.decide(f.organizer.id, f.tournament.id, entry.id, "ACCEPTED");
      entryIds.push(entry.id);
    }
    await f.service.start(f.organizer.id, f.tournament.id, {});
    const detail = await f.service.detail(f.organizer.id, f.tournament.id);
    const drawMatch = detail.matches[0]!;
    const refereeFact = {
      userId: f.organizer.id,
      role: "REFEREE" as const,
      teamEntryId: null,
      appearance: false,
      goals: 0,
      yellowCards: 0,
      redCards: 0,
      fouls: 0,
    };

    // An official draw: a confirmed result with equal scores, no winner, no advancement and no champion yet.
    const drawRecord = {
      tournamentId: f.tournament.id,
      matchId: drawMatch.id,
      result: { homeScore: 2, awayScore: 2 },
      reportRef: "report-league-draw",
      recordedByUserId: f.organizer.id,
      facts: [refereeFact],
    };
    const drawn = await f.service.applyOfficialResult(drawRecord);
    assert.equal(drawn.winnerEntryId, null, "an official League draw has no winner");
    assert.notEqual(drawn.completedAt, null);

    // Replay of the same confirmed report returns the stored result and writes nothing new.
    const replayed = await f.service.applyOfficialResult(drawRecord);
    assert.equal(replayed.id, drawn.id);
    assert.equal(
      replayed.completedAt,
      drawn.completedAt,
      "the replay returns the stored completion time",
    );
    const factRows = await db.tournamentConfirmedFact.count({
      where: { tournamentMatchId: drawMatch.id },
    });
    assert.equal(factRows, 1, "the confirmed fact is written exactly once");
    const revisions = await db.tournamentMatchResultRevision.count({
      where: { matchId: drawMatch.id },
    });
    assert.equal(revisions, 1, "the replay adds no revision");

    const afterDraw = await f.service.detail(f.organizer.id, f.tournament.id);
    assert.equal(afterDraw.championEntryId, null);
    const drawnRows = afterDraw.standings.filter((row) => row.played === 1);
    assert.equal(drawnRows.length, 2, "the two drawn Teams each have one played");
    assert.ok(drawnRows.every((row) => row.points === 1 && row.drawn === 1));
    // No bracket advancement: a League never moves a winner into a next slot or completes the tournament.
    assert.equal(afterDraw.status, "IN_PROGRESS");

    // A decided official result ranks the winner above the loser on points.
    const decisive = afterDraw.matches.find(
      (m) => m.id !== drawMatch.id && m.completedAt === null,
    )!;
    const winnerDecided = await f.service.applyOfficialResult({
      tournamentId: f.tournament.id,
      matchId: decisive.id,
      result: { homeScore: 3, awayScore: 0 },
      reportRef: "report-league-win",
      recordedByUserId: f.organizer.id,
      facts: [],
    });
    assert.equal(
      winnerDecided.winnerEntryId,
      decisive.homeEntryId,
      "the higher scorer wins a League fixture",
    );
    const table = (await f.service.detail(f.organizer.id, f.tournament.id)).standings;
    const home = table.find((row) => row.entryId === decisive.homeEntryId)!;
    const away = table.find((row) => row.entryId === decisive.awayEntryId)!;
    // Points come only from official matches: the winner has 3, plus 1 if it also drew earlier; the loser has
    // only what it earned in the draw.
    const drewHome =
      drawMatch.homeEntryId === decisive.homeEntryId ||
      drawMatch.awayEntryId === decisive.homeEntryId;
    const drewAway =
      drawMatch.homeEntryId === decisive.awayEntryId ||
      drawMatch.awayEntryId === decisive.awayEntryId;
    assert.equal(
      home.points,
      3 + (drewHome ? 1 : 0),
      "the winner's points come from official results only",
    );
    assert.equal(
      away.points,
      drewAway ? 1 : 0,
      "the loser keeps only what it earned in the official draw",
    );
    assert.equal(
      (await f.service.detail(f.organizer.id, f.tournament.id)).status,
      "IN_PROGRESS",
      "a partly played League stays open",
    );
  } finally {
    await f.cleanup();
  }
});

test("official tied knockout results preserve the score and advance the explicit better-stats or coin-toss winner", async () => {
  for (const [method, winnerSide] of [
    ["ADVANCEMENT_BETTER_STATS", "HOME"],
    ["ADVANCEMENT_COIN_TOSS", "AWAY"],
  ] as const) {
    const f = await fixture(4, 4);
    try {
      for (const [index, team] of f.teams.entries()) {
        const entry = await f.service.register(f.managers[index]!.id, f.tournament.id, team.id);
        await f.service.decide(f.organizer.id, f.tournament.id, entry.id, "ACCEPTED");
      }
      await f.service.start(f.organizer.id, f.tournament.id, {});
      const firstRound = (await f.service.detail(f.organizer.id, f.tournament.id)).matches;
      const match = firstRound.find((candidate) => candidate.homeEntryId && candidate.awayEntryId)!;
      const winnerEntryId = winnerSide === "HOME" ? match.homeEntryId : match.awayEntryId;
      const result = await f.service.applyOfficialResult({
        tournamentId: f.tournament.id,
        matchId: match.id,
        result: { homeScore: 2, awayScore: 2 },
        reportRef: `report-${method}-${match.id}`,
        recordedByUserId: f.organizer.id,
        facts: [],
        advancement: { winnerSide, method },
      });
      assert.equal(result.homeScore, 2);
      assert.equal(result.awayScore, 2);
      assert.equal(result.homePenalties, null);
      assert.equal(result.awayPenalties, null);
      assert.equal(result.winnerEntryId, winnerEntryId);
      assert.equal(result.advancementMethod, method);

      const after = await f.service.detail(f.organizer.id, f.tournament.id);
      const final = after.matches.find((candidate) => candidate.round > match.round)!;
      assert.ok(
        final.homeEntryId === winnerEntryId || final.awayEntryId === winnerEntryId,
        `${method} winner must fill the next bracket slot`,
      );
    } finally {
      await f.cleanup();
    }
  }
});

test("venue-only fixture changes preserve the exact kickoff instant and require an organizer", async () => {
  const f = await fixture(2);
  try {
    for (const [index, team] of f.teams.entries()) {
      const entry = await f.service.register(f.managers[index]!.id, f.tournament.id, team.id);
      await f.service.decide(f.organizer.id, f.tournament.id, entry.id, "ACCEPTED");
    }
    const started = await f.service.start(f.organizer.id, f.tournament.id, {});
    const match = started.matches[0]!;
    const kickoff = "2030-11-03T06:30:47.813Z";
    await f.service.schedule(f.organizer.id, f.tournament.id, match.id, { scheduledAt: kickoff });
    const venue = {
      kind: "ADDRESS",
      address: "19 Rue du Stade",
      venueCity: "Tunis",
      venueCountryCode: "TN",
    } as const;
    await assert.rejects(f.service.schedule(f.outsider.id, f.tournament.id, match.id, { venue }), {
      code: "TOURNAMENT_FORBIDDEN",
    });
    await f.service.schedule(f.organizer.id, f.tournament.id, match.id, { venue });
    const stored = await f.service.detail(f.outsider.id, f.tournament.id);
    assert.equal(stored.matches[0]?.scheduledAt, kickoff);
    assert.deepEqual(stored.matches[0]?.venue, venue);
    assert.equal(stored.matches[0]?.venueLabel, venue.address);
  } finally {
    await f.cleanup();
  }
});

test("legacy venue writes remain visible after rollback and roll-forward", async () => {
  const f = await fixture(2);
  try {
    for (const [index, team] of f.teams.entries()) {
      const entry = await f.service.register(f.managers[index]!.id, f.tournament.id, team.id);
      await f.service.decide(f.organizer.id, f.tournament.id, entry.id, "ACCEPTED");
    }
    const started = await f.service.start(f.organizer.id, f.tournament.id, {});
    const match = started.matches[0]!;
    const scheduledAt = "2030-11-03T06:30:47.813Z";
    const venue = { kind: "ADDRESS", address: "19 Rue du Stade" } as const;
    const read = async () => (await f.service.detail(f.outsider.id, f.tournament.id)).matches[0]!;
    await f.service.schedule(f.organizer.id, f.tournament.id, match.id, { scheduledAt, venue });

    // 9760104 updates only venueLabel, never the newly added structured column.
    const legacySave = (venueLabel: string | null) =>
      db.tournamentMatch.update({ where: { id: match.id }, data: { venueLabel } });

    await legacySave("Rollback Ground");
    const edited = await read();
    assert.equal(edited.venueLabel, "Rollback Ground");
    assert.equal(edited.venue, undefined);
    assert.equal(edited.scheduledAt, scheduledAt);

    await f.service.schedule(f.organizer.id, f.tournament.id, match.id, { venue });
    const raw = await db.tournamentMatch.findUniqueOrThrow({ where: { id: match.id } });
    assert.equal(raw.venueLabel, venue.address, "old readers must see structured writes");

    // The old form resends the displayed label when it edits the kickoff only.
    await db.tournamentMatch.update({
      where: { id: match.id },
      data: { scheduledAt: new Date("2030-11-03T07:00:00.000Z"), venueLabel: venue.address },
    });
    assert.deepEqual((await read()).venue, venue, "a resent label must not erase the venue");
    await f.service.schedule(f.organizer.id, f.tournament.id, match.id, { scheduledAt });

    await legacySave(null);
    const cleared = await read();
    assert.equal(cleared.venueLabel, null);
    assert.equal(cleared.venue, undefined);
    assert.equal(cleared.scheduledAt, scheduledAt);

    await f.service.schedule(f.organizer.id, f.tournament.id, match.id, { venue });
    await f.service.schedule(f.organizer.id, f.tournament.id, match.id, {
      scheduledAt: "2030-11-03T07:00:00.000Z",
    });
    assert.deepEqual((await read()).venue, venue, "a kickoff-only update must not erase the venue");
    await f.service.schedule(f.organizer.id, f.tournament.id, match.id, { venue: null });
    assert.equal((await read()).venueLabel, null);
    assert.equal((await read()).venue, undefined);
  } finally {
    await f.cleanup();
  }
});
