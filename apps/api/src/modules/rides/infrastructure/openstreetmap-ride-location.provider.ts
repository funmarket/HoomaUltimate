import { createHash } from "node:crypto";
import { RideLocationProviderError } from "../application/ride-location-provider-error.js";
import type {
  RideLocationProvider,
  RideMapPreviewCoordinates,
} from "../application/ride-map-preview.js";
import { isLocationCoordinate, readRideLocationResponse } from "./ride-location-response.js";
import type { RedisClient } from "../../../infrastructure/redis/redis-client.js";

type Fetcher = typeof fetch;
type LocationResult = {
  readonly label: string;
  readonly latitude: number;
  readonly longitude: number;
};

const CACHE_TTL_SECONDS = 86_400;
const REQUEST_INTERVAL_MS = 1_100;
const MAX_QUEUE_WAIT_MS = 4_500;
const SLOT_KEY = "hooma:ride:openstreetmap:geocoder-next:v1";
const RESERVE_SLOT_SCRIPT = `
local time = redis.call('TIME')
local now = (tonumber(time[1]) * 1000) + math.floor(tonumber(time[2]) / 1000)
local interval = tonumber(ARGV[1])
local maxWait = tonumber(ARGV[2])
local nextAt = tonumber(redis.call('GET', KEYS[1]) or '0')
local slotAt = math.max(now, nextAt)
local wait = slotAt - now
if wait > maxWait then return -1 end
redis.call('SET', KEYS[1], tostring(slotAt + interval), 'PX', tostring(interval * 20))
return wait
`;

export interface OpenStreetMapRideLocationProviderOptions {
  readonly baseUrl: string;
  readonly userAgent: string;
  readonly redis: Pick<RedisClient, "command">;
  readonly fetcher?: Fetcher;
}

export class OpenStreetMapRideLocationProvider implements RideLocationProvider {
  private readonly baseUrl: URL;
  private readonly fetcher: Fetcher;

  constructor(private readonly options: OpenStreetMapRideLocationProviderOptions) {
    this.baseUrl = new URL(options.baseUrl);
    this.baseUrl.pathname = `${this.baseUrl.pathname.replace(/\/+$/, "")}/`;
    this.fetcher = options.fetcher ?? fetch;
  }

  async searchLocations(query: string): Promise<readonly LocationResult[]> {
    const normalizedQuery = query.trim().replace(/\s+/g, " ");
    if (!normalizedQuery) return [];
    return this.cached("search", normalizedQuery, async () => {
      const url = new URL("search", this.baseUrl);
      url.searchParams.set("q", normalizedQuery);
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("limit", "5");
      const payload = await readRideLocationResponse(
        this.fetcher,
        url,
        { provider: "openstreetmap", operation: "search" },
        this.requestHeaders(),
      );
      if (!Array.isArray(payload))
        throw new RideLocationProviderError({
          provider: "openstreetmap",
          operation: "search",
          category: "invalid_response",
          status: 200,
        });
      return payload.slice(0, 5).map((entry) => this.parseResult(entry, "search"));
    });
  }

  async reverseLocation(coordinates: RideMapPreviewCoordinates): Promise<LocationResult | null> {
    const key = `${coordinates.latitude.toFixed(6)},${coordinates.longitude.toFixed(6)}`;
    const results = await this.cached("reverse", key, async () => {
      const url = new URL("reverse", this.baseUrl);
      url.searchParams.set("lat", String(coordinates.latitude));
      url.searchParams.set("lon", String(coordinates.longitude));
      url.searchParams.set("format", "jsonv2");
      const payload = await readRideLocationResponse(
        this.fetcher,
        url,
        { provider: "openstreetmap", operation: "reverse" },
        this.requestHeaders(),
      );
      if (!payload || typeof payload !== "object" || Array.isArray(payload))
        throw new RideLocationProviderError({
          provider: "openstreetmap",
          operation: "reverse",
          category: "invalid_response",
          status: 200,
        });
      const result = this.parseResult(payload, "reverse");
      return [{ ...result, latitude: coordinates.latitude, longitude: coordinates.longitude }];
    });
    return results[0] ?? null;
  }

  private requestHeaders(): HeadersInit {
    return { accept: "application/json", "user-agent": this.options.userAgent };
  }

  private parseResult(value: unknown, operation: "search" | "reverse"): LocationResult {
    const result = value as { display_name?: unknown; lat?: unknown; lon?: unknown } | null;
    const latitude = typeof result?.lat === "string" ? Number(result.lat) : result?.lat;
    const longitude = typeof result?.lon === "string" ? Number(result.lon) : result?.lon;
    if (
      typeof result?.display_name !== "string" ||
      !result.display_name.trim() ||
      !isLocationCoordinate(latitude, 90) ||
      !isLocationCoordinate(longitude, 180)
    )
      throw new RideLocationProviderError({
        provider: "openstreetmap",
        operation,
        category: "invalid_response",
        status: 200,
      });
    return { label: result.display_name, latitude, longitude };
  }

  private async cached(
    operation: "search" | "reverse",
    input: string,
    load: () => Promise<readonly LocationResult[]>,
  ): Promise<readonly LocationResult[]> {
    const key = `hooma:ride:openstreetmap:geocoder-cache:v1:${createHash("sha256")
      .update(`${this.baseUrl.href}:${operation}:${input.toLocaleLowerCase()}`)
      .digest("hex")}`;
    const cached = await this.readCache(key);
    if (cached) return cached;
    await this.reserveRequestSlot(operation);
    const afterWait = await this.readCache(key);
    if (afterWait) return afterWait;
    const results = await load();
    await this.options.redis.command([
      "SET",
      key,
      JSON.stringify(results),
      "EX",
      String(CACHE_TTL_SECONDS),
    ]);
    return results;
  }

  private async readCache(key: string): Promise<readonly LocationResult[] | null> {
    const value = await this.options.redis.command(["GET", key]);
    if (typeof value !== "string") return null;
    try {
      const parsed: unknown = JSON.parse(value);
      if (
        Array.isArray(parsed) &&
        parsed.every(
          (item) =>
            item &&
            typeof item.label === "string" &&
            isLocationCoordinate(item.latitude, 90) &&
            isLocationCoordinate(item.longitude, 180),
        )
      )
        return parsed as LocationResult[];
    } catch {
      // An invalid cached value is ignored and replaced by a validated response.
    }
    return null;
  }

  private async reserveRequestSlot(operation: "search" | "reverse"): Promise<void> {
    const delay = await this.options.redis.command([
      "EVAL",
      RESERVE_SLOT_SCRIPT,
      "1",
      SLOT_KEY,
      String(REQUEST_INTERVAL_MS),
      String(MAX_QUEUE_WAIT_MS),
    ]);
    if (typeof delay !== "number" || delay < 0)
      throw new RideLocationProviderError({
        provider: "openstreetmap",
        operation,
        category: "rate_limited",
        status: null,
      });
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  }
}
