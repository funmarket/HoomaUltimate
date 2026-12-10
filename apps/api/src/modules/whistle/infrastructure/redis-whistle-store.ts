import { AppError } from "../../../http/errors/app-error.js";
import {
  type RedisClient,
  RedisClientError,
  type RedisValue,
} from "../../../infrastructure/redis/redis-client.js";
import type { WhistleTransientStore } from "../application/whistle.store.js";

function whistleRedisError(error: unknown): AppError {
  if (error instanceof RedisClientError) {
    if (error.kind === "TIMEOUT") {
      return new AppError(503, "WHISTLE_REDIS_TIMEOUT", "Whistle transient store timed out");
    }
    if (error.kind === "PROTOCOL" || error.kind === "COMMAND") {
      return new AppError(
        503,
        "WHISTLE_REDIS_PROTOCOL",
        "Whistle transient store returned an invalid response",
      );
    }
    if (error.kind === "CONFIG") {
      return new AppError(503, "WHISTLE_REDIS_CONFIG", "Whistle transient store is misconfigured");
    }
  }
  return new AppError(503, "WHISTLE_REDIS_UNAVAILABLE", "Whistle transient store is unavailable");
}

export class RedisWhistleStore implements WhistleTransientStore {
  constructor(private readonly redis: RedisClient) {}

  private bodyKey(whistleId: string) {
    return `whistle:body:${whistleId}`;
  }

  private async command(parts: readonly string[]): Promise<RedisValue> {
    try {
      return await this.redis.command(parts);
    } catch (error) {
      throw whistleRedisError(error);
    }
  }

  async putBody(whistleId: string, body: string, expiresAt: Date): Promise<void> {
    const result = await this.command([
      "SET",
      this.bodyKey(whistleId),
      body,
      "PXAT",
      String(expiresAt.getTime()),
      "NX",
    ]);
    if (result !== "OK") {
      throw new AppError(503, "WHISTLE_BODY_STORE_FAILED", "Could not store Whistle body");
    }
  }

  async getBodies(whistleIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (whistleIds.length === 0) return new Map();

    const result = await this.command([
      "MGET",
      ...whistleIds.map((whistleId) => this.bodyKey(whistleId)),
    ]);
    if (!Array.isArray(result) || result.length !== whistleIds.length) {
      throw new AppError(503, "WHISTLE_REDIS_PROTOCOL", "Invalid Whistle body response");
    }

    const bodies = new Map<string, string>();
    for (let index = 0; index < whistleIds.length; index += 1) {
      const body = result[index];
      if (body === null) continue;
      if (typeof body !== "string") {
        throw new AppError(503, "WHISTLE_REDIS_PROTOCOL", "Invalid Whistle body response");
      }
      bodies.set(whistleIds[index]!, body);
    }
    return bodies;
  }

  async extendBodies(whistleIds: readonly string[], expiresAt: Date): Promise<readonly string[]> {
    if (!whistleIds.length) return [];
    const extended = await this.command([
      "EVAL",
      `local live = {}
       for i, key in ipairs(KEYS) do
         if redis.call("EXISTS", key) == 1 then
           redis.call("PEXPIREAT", key, ARGV[1], "GT")
           live[#live + 1] = i
         end
       end
       return live`,
      String(whistleIds.length),
      ...whistleIds.map((id) => this.bodyKey(id)),
      String(expiresAt.getTime()),
    ]);
    if (!Array.isArray(extended)) {
      throw new AppError(503, "WHISTLE_REDIS_PROTOCOL", "Invalid Whistle expiry response");
    }
    return extended.map((index) => {
      const id =
        typeof index === "number" && Number.isInteger(index) ? whistleIds[index - 1] : undefined;
      if (!id) {
        throw new AppError(503, "WHISTLE_REDIS_PROTOCOL", "Invalid Whistle expiry response");
      }
      return id;
    });
  }

  async deleteBody(whistleId: string): Promise<void> {
    await this.command(["DEL", this.bodyKey(whistleId)]);
  }
}
