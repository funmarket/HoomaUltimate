import type {
  GearUpListQueryInput,
  GearUpLocationOptions,
  GearUpProduct,
  GearUpProductCreateInput,
  GearUpProductUpdateInput,
  GearUpSettings,
  ManagedGearUpShop,
  GearUpProductDiscoveryPage,
  GearUpProductDiscoveryQueryInput,
  GearUpProductImage,
  GearUpProductImageDelivery,
  GearUpShopSuggestionInput,
  GearUpShopSuggestionResult,
  PublicGearUpShop,
} from "@hooma/contracts/gear-up";
import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { request, requestBinary, type HoomaTransport } from "../http";

export type GearUpPublicListFilters = Partial<GearUpListQueryInput>;
export type GearUpPublicProductFilters = Partial<GearUpProductDiscoveryQueryInput>;

function productQueryString(input: GearUpPublicProductFilters): string {
  const params = new URLSearchParams();
  if (input.q) params.set("q", input.q);
  if (input.offer) params.set("offer", input.offer);
  if (input.sport) params.set("sport", input.sport);
  if (input.category) params.set("category", input.category);
  if (input.city) params.set("city", input.city);
  if (input.houma) params.set("houma", input.houma);
  if (input.featured !== undefined) params.set("featured", String(input.featured));
  if (input.cursor) params.set("cursor", input.cursor);
  if (input.limit !== undefined) params.set("limit", String(input.limit));
  const value = params.toString();
  return value ? `?${value}` : "";
}

function queryString(input: GearUpPublicListFilters): string {
  const params = new URLSearchParams();
  if (input.q) params.set("q", input.q);
  if (input.source) params.set("source", input.source);
  if (input.offer) params.set("offer", input.offer);
  if (input.sport) params.set("sport", input.sport);
  if (input.category) params.set("category", input.category);
  if (input.city) params.set("city", input.city);
  if (input.houma) params.set("houma", input.houma);
  if (input.limit !== undefined) params.set("limit", String(input.limit));
  const value = params.toString();
  return value ? `?${value}` : "";
}

function managedProductPath(placeId: string, productId?: string): string {
  const base = `/api/v1/gear-up/shops/${encodeURIComponent(placeId)}/products`;
  return productId ? `${base}/${encodeURIComponent(productId)}` : base;
}

export function createGearUpApi(transport: HoomaTransport) {
  const productAction = (placeId: string, productId: string, action: string) =>
    request<GearUpProduct>(transport, `${managedProductPath(placeId, productId)}/${action}`, {
      method: "POST",
    });
  return {
    // Owner product management: server-side `canManage` is the only authority.
    settings: () => request<GearUpSettings>(transport, "/api/v1/gear-up/settings"),
    getManagedShop: (placeId: string) =>
      request<ManagedGearUpShop>(
        transport,
        `/api/v1/gear-up/shops/${encodeURIComponent(placeId)}/manage`,
      ),
    listManagedProducts: (placeId: string) =>
      request<GearUpProduct[]>(transport, `${managedProductPath(placeId)}/manage`),
    createProduct: (
      placeId: string,
      input: Omit<GearUpProductCreateInput, "currency"> & { currency?: string },
    ) =>
      request<GearUpProduct>(transport, managedProductPath(placeId), {
        method: "POST",
        body: JSON.stringify(input),
      }),
    updateProduct: (placeId: string, productId: string, input: GearUpProductUpdateInput) =>
      request<GearUpProduct>(transport, managedProductPath(placeId, productId), {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    featureProduct: (placeId: string, productId: string) =>
      productAction(placeId, productId, "feature"),
    unfeatureProduct: (placeId: string, productId: string) =>
      productAction(placeId, productId, "unfeature"),
    archiveProduct: (placeId: string, productId: string) =>
      productAction(placeId, productId, "archive"),
    restoreProduct: (placeId: string, productId: string) =>
      productAction(placeId, productId, "restore"),
    listManagedImages: (placeId: string, productId: string) =>
      request<GearUpProductImage[]>(transport, `${managedProductPath(placeId, productId)}/images`),
    managedImageDelivery: (placeId: string, productId: string, imageId: string) =>
      request<GearUpProductImageDelivery>(
        transport,
        `${managedProductPath(placeId, productId)}/images/${encodeURIComponent(imageId)}/delivery`,
      ),
    addExternalImage: (placeId: string, productId: string, url: string) =>
      request<GearUpProductImage>(
        transport,
        `${managedProductPath(placeId, productId)}/images/external`,
        { method: "POST", body: JSON.stringify({ url }) },
      ),
    uploadImage: (placeId: string, productId: string, file: File) =>
      requestBinary<GearUpProductImage>(
        transport,
        `${managedProductPath(placeId, productId)}/images/upload`,
        file,
        file.type,
        { method: "POST" },
      ),
    reorderImages: (placeId: string, productId: string, imageIds: readonly string[]) =>
      request<GearUpProductImage[]>(
        transport,
        `${managedProductPath(placeId, productId)}/images/order`,
        { method: "PUT", body: JSON.stringify({ imageIds }) },
      ),
    deleteImage: (placeId: string, productId: string, imageId: string) =>
      request<{ ok: true }>(
        transport,
        `${managedProductPath(placeId, productId)}/images/${encodeURIComponent(imageId)}`,
        { method: "DELETE" },
      ),

    directionsVenue: (placeId: string, signal: AbortSignal) =>
      request<DirectionsVenue | null>(
        transport,
        `/api/public/v1/gear-up/shops/${encodeURIComponent(placeId)}/directions-venue`,
        { signal },
      ),
    drivingDirections: (placeId: string, origin: GeographicCoordinates, signal: AbortSignal) =>
      request<DrivingDirectionsResult>(
        transport,
        `/api/v1/gear-up/shops/${encodeURIComponent(placeId)}/driving-directions`,
        { method: "POST", body: JSON.stringify({ origin }), signal },
      ),
    suggestShop: (input: GearUpShopSuggestionInput) =>
      request<GearUpShopSuggestionResult>(transport, "/api/v1/gear-up/shops", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    listSubmittedShops: () =>
      request<ManagedGearUpShop[]>(transport, "/api/v1/gear-up/shops/submitted"),
    locationOptions: (city: string, signal?: AbortSignal) =>
      request<GearUpLocationOptions>(
        transport,
        `/api/public/v1/gear-up/locations${city ? `?city=${encodeURIComponent(city)}` : ""}`,
        { ...(signal ? { signal } : {}) },
      ),
    listShops: (input: GearUpPublicListFilters = {}, signal?: AbortSignal) =>
      request<PublicGearUpShop[]>(transport, `/api/public/v1/gear-up${queryString(input)}`, {
        ...(signal ? { signal } : {}),
      }),
    nearbyShops: (
      input: GearUpPublicListFilters,
      point: GeographicCoordinates,
      signal?: AbortSignal,
    ) =>
      request<PublicGearUpShop[]>(transport, "/api/public/v1/gear-up/nearby", {
        ...(signal ? { signal } : {}),
        method: "POST",
        body: JSON.stringify({ ...input, lat: point.latitude, lng: point.longitude }),
        cache: "no-store",
        headers: { "cache-control": "no-store" },
      }),
    getShop: (placeId: string) =>
      request<PublicGearUpShop>(
        transport,
        `/api/public/v1/gear-up/shops/${encodeURIComponent(placeId)}`,
      ),
    listShopProducts: (placeId: string) =>
      request<GearUpProduct[]>(
        transport,
        `/api/public/v1/gear-up/shops/${encodeURIComponent(placeId)}/products`,
      ),
    listProducts: (input: GearUpPublicProductFilters = {}, signal?: AbortSignal) =>
      request<GearUpProductDiscoveryPage>(
        transport,
        `/api/public/v1/gear-up/products${productQueryString(input)}`,
        { ...(signal ? { signal } : {}) },
      ),
    nearbyProducts: (
      input: GearUpPublicProductFilters,
      point: GeographicCoordinates,
      signal?: AbortSignal,
    ) =>
      request<GearUpProductDiscoveryPage>(transport, "/api/public/v1/gear-up/products/nearby", {
        ...(signal ? { signal } : {}),
        method: "POST",
        body: JSON.stringify({
          ...input,
          ...(input.featured !== undefined ? { featured: String(input.featured) } : {}),
          lat: point.latitude,
          lng: point.longitude,
        }),
        cache: "no-store",
        headers: { "cache-control": "no-store" },
      }),
    getProduct: (productId: string) =>
      request<GearUpProduct>(
        transport,
        `/api/public/v1/gear-up/products/${encodeURIComponent(productId)}`,
      ),
    listProductImages: (productId: string) =>
      request<GearUpProductImage[]>(
        transport,
        `/api/public/v1/gear-up/products/${encodeURIComponent(productId)}/images`,
      ),
    productImageDelivery: (productId: string, imageId: string, signal?: AbortSignal) =>
      request<GearUpProductImageDelivery>(
        transport,
        `/api/public/v1/gear-up/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}/delivery`,
        { ...(signal ? { signal } : {}) },
      ),
  };
}
