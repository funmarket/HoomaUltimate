import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import type {
  ArenaOwnSoloLive,
  ArenaSoloLive,
  ArenaSoloLiveList,
} from "@hooma/contracts/arena-solo";
import { startArena, type Athlete } from "./helpers/arena-api.js";

let arena: Awaited<ReturnType<typeof startArena>>;
let ana: Athlete;
let ben: Athlete;
let guest: Athlete;
let fans: Athlete[];
before(async () => {
  arena = await startArena();
  [ana, ben] = await Promise.all(["ana", "ben"].map((name) => arena.athlete(name)));
  [guest, ...fans] = (await Promise.all(
    ["guest", "f1", "f2", "f3"].map((name) => arena.athlete(name, [])),
  )) as [Athlete, ...Athlete[]];
});
after(() => arena.close());

const path = "/v1/arena/solo";
const lesson = {
  kind: "LESSON",
  name: "Hill training for beginners",
  link: "https://youtu.be/dQw4w9WgXcQ",
};
const status = async (who: Athlete | null, route: string, method = "POST", body?: unknown) =>
  (await arena.call(who, `${path}${route}`, method, body)).status;
const listed = async () =>
  (await arena.read<ArenaSoloLiveList>(null, "/public/v1/arena/solo")).items.map(({ id }) => id);
const start = (who: Athlete, more: object = {}) =>
  arena.read<ArenaSoloLive>(who, path, "POST", { ...lesson, ...more });

test("one athlete goes live alone, everyone can watch, and nothing is won", async () => {
  assert.equal(await status(null, "", "POST", lesson), 401);
  assert.equal(await status(guest, "", "POST", lesson), 409, "join Arena first");
  assert.equal(await status(ana, "", "POST", { ...lesson, link: "https://vimeo.com/1" }), 400);
  const first = await start(ana);
  const live = await start(ana, { kind: "ADVICE" });
  const ids = await listed();
  assert.ok(ids.includes(live.id) && !ids.includes(first.id), "one live at a time");
  const seen = await arena.read<ArenaSoloLive>(null, `/public/v1/arena/solo/${live.id}`);
  assert.deepEqual(
    [seen.name, seen.kind, seen.athlete.username, seen.stream?.ref],
    [lesson.name, "ADVICE", ana.username, "dQw4w9WgXcQ"],
  );
  assert.equal((await arena.read<ArenaOwnSoloLive>(ana, path)).live?.id, live.id);
  assert.equal(await status(ben, `/${live.id}/finish`), 404);
  assert.equal(await status(ana, `/${live.id}/finish`), 200);
  assert.ok(!(await listed()).includes(live.id));
  assert.equal((await arena.read<ArenaOwnSoloLive>(ana, path)).live, null);
  const over = await arena.read<ArenaSoloLive>(null, `/public/v1/arena/solo/${live.id}`);
  assert.deepEqual([over.live, over.stream], [false, null]);
});

test("others step into a Jam Cypher, and only into one", async () => {
  const plain = await start(ana);
  assert.equal(await status(ben, `/${plain.id}/circle`, "PUT"), 409);
  const cypher = await start(ana, { kind: "JAM_CYPHER", name: "Friday cypher" });
  assert.equal(await status(guest, `/${cypher.id}/circle`, "PUT"), 409, "join Arena first");
  for (let i = 0; i < 2; i++) assert.equal(await status(ben, `/${cypher.id}/circle`, "PUT"), 200);
  const circle = async () =>
    (await arena.read<ArenaSoloLive>(null, `/public/v1/arena/solo/${cypher.id}`)).circle.map(
      ({ username }) => username,
    );
  assert.deepEqual(await circle(), [ben.username]);
  assert.equal(await status(ben, `/${cypher.id}/circle`, "DELETE"), 200);
  assert.deepEqual(await circle(), []);
});

test("three reports, three hours or leaving Arena end what everyone sees", async () => {
  const live = await start(ana);
  assert.equal(await status(ana, `/${live.id}/report`), 409);
  for (const fan of fans) assert.equal(await status(fan, `/${live.id}/report`), 200);
  assert.ok(!(await listed()).includes(live.id));
  assert.equal((await arena.call(null, `/public/v1/arena/solo/${live.id}`)).status, 404);

  const long = await start(ana);
  await arena.db.arenaSoloLive.update({
    where: { id: long.id },
    data: { startedAt: new Date(Date.now() - 3 * 3_600_000 - 1000) },
  });
  assert.ok(!(await listed()).includes(long.id));

  const last = await start(ben);
  await arena.read(ben, "/v1/arena/enrollment", "DELETE");
  assert.ok(!(await listed()).includes(last.id));
});

test("live is for athletes 18 and over", async () => {
  await arena.db.arenaAthletePassport.create({
    data: { userId: ana.userId, birthDate: new Date(Date.now() - 15 * 365 * 86_400_000) },
  });
  assert.equal(await status(ana, "", "POST", lesson), 409);
});
