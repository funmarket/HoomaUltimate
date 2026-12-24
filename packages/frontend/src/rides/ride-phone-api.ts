import { request, type HoomaTransport } from "../http";

export type RidePhoneStatus = { readonly available: boolean; readonly phone: string | null };

export type RideContactList = {
  /** The signed-in member's part in this Ride; null when they have none. */
  readonly viewer: "DRIVER" | "PASSENGER" | null;
  /** Whether that member's own number is being shown. */
  readonly sharing: boolean;
  readonly contacts: readonly {
    readonly role: "DRIVER" | "PASSENGER";
    readonly name: string;
    readonly phone: string;
  }[];
};

export function createRidePhoneApi(transport: HoomaTransport) {
  const ride = (kind: "offers" | "requests", id: string) =>
    `/api/v1/rides/${kind}/${encodeURIComponent(id)}`;
  const choose = (path: string, share: boolean) =>
    request<unknown>(transport, path, { method: "PUT", body: JSON.stringify({ share }) });
  return {
    status: (signal?: AbortSignal) =>
      request<RidePhoneStatus>(transport, "/api/v1/me/phone", signal ? { signal } : undefined),
    startVerification: () =>
      request<{ url: string; expiresAt: string }>(transport, "/api/v1/me/phone/verification", {
        method: "POST",
      }),
    contacts: (kind: "offers" | "requests", id: string, signal?: AbortSignal) =>
      request<RideContactList>(
        transport,
        `${ride(kind, id)}/contacts`,
        signal ? { signal } : undefined,
      ),
    showToMembers: (offerId: string, share: boolean) =>
      choose(`${ride("offers", offerId)}/phone-visibility`, share),
    shareWithDriver: (kind: "offers" | "requests", id: string, share: boolean) =>
      choose(`${ride(kind, id)}/phone-share`, share),
  };
}
