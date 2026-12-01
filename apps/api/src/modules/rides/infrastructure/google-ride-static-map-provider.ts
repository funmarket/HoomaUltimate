import { RideLocationProviderError } from "../application/ride-location-provider-error.js";
import { readRideLocationResponse, isLocationCoordinate } from "./ride-location-response.js";
import type {
  RideMapPreviewCoordinates,
  RideMapPreviewImage,
  RideStaticMapProvider,
} from "../application/ride-map-preview.js";

type Fetcher = typeof fetch;

export interface GoogleRideStaticMapProviderOptions {
  readonly apiKey: string;
  readonly fetcher?: Fetcher;
}

const STATIC_MAP_URL = "https://maps.googleapis.com/maps/api/staticmap";
const STATIC_MAP_SIZE = "640x360";
const STATIC_MAP_SCALE = "2";
const PUBLIC_DESTINATION_ZOOM = "13";
const PRIVATE_MEETING_POINT_ZOOM = "16";
const PUBLIC_MARKER_COLOR = "0xd9bf71";
const PRIVATE_MARKER_COLOR = "green";
const FETCH_TIMEOUT_MS = 4500;

export class GoogleRideStaticMapProvider implements RideStaticMapProvider {
  private readonly fetcher: Fetcher;

  constructor(private readonly options: GoogleRideStaticMapProviderOptions) {
    this.fetcher = options.fetcher ?? fetch;
  }

  async searchLocations(query: string) {
    const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    url.searchParams.set("address", query.trim());
    url.searchParams.set("key", this.options.apiKey);
    return this.geocodingResults(
      await readRideLocationResponse(this.fetcher, url, {
        provider: "google",
        operation: "search",
      }),
      "search",
    );
  }

  async reverseLocation(coordinates: RideMapPreviewCoordinates) {
    const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    url.searchParams.set("latlng", `${coordinates.latitude},${coordinates.longitude}`);
    url.searchParams.set("key", this.options.apiKey);
    const results = this.geocodingResults(
      await readRideLocationResponse(this.fetcher, url, {
        provider: "google",
        operation: "reverse",
      }),
      "reverse",
    );
    return results[0] ? { label: results[0].label, ...coordinates } : null;
  }

  private geocodingResults(payload: Record<string, unknown>, operation: "search" | "reverse") {
    if (payload.status !== "OK" && payload.status !== "ZERO_RESULTS") {
      throw new RideLocationProviderError({
        provider: "google",
        operation,
        category: typeof payload.status === "string" ? "provider_denied" : "invalid_response",
        status: 200,
      });
    }
    if (!Array.isArray(payload.results))
      throw new RideLocationProviderError({
        provider: "google",
        operation,
        category: "invalid_response",
        status: 200,
      });
    return payload.results.slice(0, 5).map((result: GoogleGeocodeResult) => {
      if (
        !result ||
        typeof result.formatted_address !== "string" ||
        !result.formatted_address.trim() ||
        !isLocationCoordinate(result.geometry?.location?.lat, 90) ||
        !isLocationCoordinate(result.geometry?.location?.lng, 180)
      )
        throw new RideLocationProviderError({
          provider: "google",
          operation,
          category: "invalid_response",
          status: 200,
        });
      return {
        label: result.formatted_address,
        latitude: result.geometry.location.lat,
        longitude: result.geometry.location.lng,
      };
    });
  }

  async renderPublicDestinationMap(input: {
    readonly searchText: string;
    readonly coordinates?: RideMapPreviewCoordinates | null;
  }): Promise<RideMapPreviewImage | null> {
    const searchText = input.searchText.trim();
    const center = input.coordinates
      ? `${input.coordinates.latitude},${input.coordinates.longitude}`
      : searchText;
    if (!center) return null;

    return this.renderStaticMap(center, PUBLIC_DESTINATION_ZOOM, PUBLIC_MARKER_COLOR);
  }

  async renderPrivateMeetingPointMap(input: {
    readonly coordinates: RideMapPreviewCoordinates | null;
  }): Promise<RideMapPreviewImage | null> {
    if (!input.coordinates) return null;
    if (
      !Number.isFinite(input.coordinates.latitude) ||
      !Number.isFinite(input.coordinates.longitude)
    ) {
      return null;
    }

    const center = `${input.coordinates.latitude},${input.coordinates.longitude}`;
    return this.renderStaticMap(center, PRIVATE_MEETING_POINT_ZOOM, PRIVATE_MARKER_COLOR);
  }

  private async renderStaticMap(
    center: string,
    zoom: string,
    markerColor: string,
  ): Promise<RideMapPreviewImage | null> {
    const url = new URL(STATIC_MAP_URL);
    url.searchParams.set("center", center);
    url.searchParams.set("zoom", zoom);
    url.searchParams.set("size", STATIC_MAP_SIZE);
    url.searchParams.set("scale", STATIC_MAP_SCALE);
    url.searchParams.set("maptype", "roadmap");
    url.searchParams.set("markers", `color:${markerColor}|${center}`);
    url.searchParams.set("key", this.options.apiKey);

    const response = await this.request(url);
    if (!response?.ok) return null;

    const contentType = response.headers.get("content-type") ?? "image/png";
    if (!contentType.startsWith("image/")) return null;

    return {
      contentType,
      body: new Uint8Array(await response.arrayBuffer()),
    };
  }

  private async request(url: URL): Promise<Response | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      return await this.fetcher(url, { signal: controller.signal });
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }
}

type GoogleGeocodeResult = {
  readonly formatted_address: string;
  readonly geometry: { readonly location: { readonly lat: number; readonly lng: number } };
};
