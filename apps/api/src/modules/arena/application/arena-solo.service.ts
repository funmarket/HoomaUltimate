import { parseStreamLink } from "@hooma/contracts/arena-live";
import {
  arenaOwnSoloLiveSchema,
  arenaSoloLiveListSchema,
  arenaSoloLiveSchema,
  type ArenaOwnSoloLive,
  type ArenaSoloLive,
  type ArenaSoloLiveCreate,
  type ArenaSoloLiveList,
} from "@hooma/contracts/arena-solo";
import {
  ArenaChallengeError,
  joinArenaFirst,
  liveIsForAdults,
  streamLinkInvalid,
} from "../domain/arena-challenge-error.js";
import { LIVE_FOR_MS } from "../domain/arena-live-window.js";
import type { ArenaAgeReader } from "./arena-age.reader.js";
import type { ArenaPeople } from "./arena-people.js";
import type { ArenaSoloRecord, ArenaSoloRepository } from "./arena-solo.repository.js";

const notFound = () => new ArenaChallengeError(404, "ARENA_CHALLENGE_NOT_FOUND", "Live not found");
const unavailable = (message: string) =>
  new ArenaChallengeError(409, "ARENA_SOLO_UNAVAILABLE", message);

/** One athlete live without an opponent: no vote, no result, nothing in Ranks. */
export class ArenaSoloService {
  constructor(
    private readonly repository: ArenaSoloRepository,
    private readonly people: Pick<ArenaPeople, "read">,
    private readonly ages: ArenaAgeReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async start(userId: string, { kind, name, link }: ArenaSoloLiveCreate): Promise<ArenaSoloLive> {
    const stream = parseStreamLink(link);
    if (!stream) throw streamLinkInvalid();
    const startedAt = this.now();
    if (await this.ages.someoneIsUnder18([userId], startedAt)) throw liveIsForAdults();
    const record = await this.repository.start({ userId, kind, name, ...stream, startedAt });
    if (!record) throw joinArenaFirst();
    return this.view(record);
  }

  async list(): Promise<ArenaSoloLiveList> {
    const rows = await this.repository.list(this.liveSince());
    const people = await this.people.read(rows.map(({ userId }) => userId));
    return arenaSoloLiveListSchema.parse({
      items: rows.flatMap(({ id, kind, name, userId, startedAt }) => {
        const athlete = people.get(userId);
        if (!athlete) return [];
        return [{ id, kind, name, athlete, startedAt: startedAt.toISOString(), live: true }];
      }),
    });
  }

  async getPublic(id: string): Promise<ArenaSoloLive> {
    return this.view(await this.shown(id));
  }

  async getOwn(userId: string): Promise<ArenaOwnSoloLive> {
    const record = await this.repository.findOwn(userId, this.liveSince());
    return arenaOwnSoloLiveSchema.parse({ live: record && (await this.view(record)) });
  }

  async finish(userId: string, id: string): Promise<void> {
    const record = await this.repository.find(id);
    if (record?.userId !== userId) throw notFound();
    await this.repository.finish(id, this.now());
  }

  /** Nobody invites and nobody judges: whoever steps in is in. */
  async stepIn(userId: string, id: string): Promise<ArenaSoloLive> {
    const record = await this.shown(id);
    if (record.kind !== "JAM_CYPHER" || !this.isLive(record)) {
      throw unavailable("There is no open circle here.");
    }
    if (record.userId === userId) throw unavailable("This is your own circle.");
    if (!(await this.repository.stepIn(id, userId))) throw joinArenaFirst();
    return this.view(record);
  }

  async stepOut(userId: string, id: string): Promise<ArenaSoloLive> {
    const record = await this.shown(id);
    await this.repository.stepOut(id, userId);
    return this.view(record);
  }

  async report(userId: string, id: string): Promise<void> {
    const record = await this.shown(id);
    if (record.userId === userId) throw unavailable("This is your own live.");
    await this.repository.report(id, userId, this.now());
  }

  private liveSince() {
    return new Date(this.now().getTime() - LIVE_FOR_MS);
  }

  private isLive({ startedAt, finishedAt }: ArenaSoloRecord) {
    return !finishedAt && startedAt > this.liveSince();
  }

  private async shown(id: string) {
    const record = await this.repository.find(id);
    if (!record || record.hiddenAt) throw notFound();
    return record;
  }

  private async view(record: ArenaSoloRecord): Promise<ArenaSoloLive> {
    const { id, kind, name, userId, provider, ref, startedAt } = record;
    const circle = kind === "JAM_CYPHER" ? await this.repository.listCircle(id) : [];
    const people = await this.people.read([userId, ...circle]);
    const athlete = people.get(userId);
    if (!athlete) throw notFound();
    const live = this.isLive(record);
    return arenaSoloLiveSchema.parse({
      id,
      kind,
      name,
      athlete,
      startedAt: startedAt.toISOString(),
      live,
      stream: live ? { provider, ref } : null,
      circle: circle.flatMap((one) => people.get(one) ?? []),
    });
  }
}
