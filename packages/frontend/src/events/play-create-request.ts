import { footballFormatSchema, refereeUsernameSchema } from "@hooma/contracts";
import { playDisplayFrequencySchema, playPitchSurfaceSchema } from "@hooma/contracts/events";
import { cashCurrencySchema, currencyMinorUnitExponent } from "@hooma/contracts/money";
import type { PublicPitch } from "@hooma/contracts/pitch";
import { detectDeviceTimezone } from "../time/device-timezone";
import { resolvePlayScheduleTime, type playEventPrefillFromSearch } from "./play-event-prefill";
import { countryFromVenueAddress } from "./play-venue-country";
import type { useEventApi } from "./useEventApi";

type CreateRequest = Parameters<ReturnType<typeof useEventApi>["create"]>[0];

/** What stops publishing: the screen that fixes it and the `play` catalog key that says why. */
export type PlayRequestProblem = {
  readonly step?: string;
  readonly key?: string;
  readonly refereeKey?: string;
};

/** Reads the Create Match form into the publish request, or says what must be corrected first. */
export function readPlayRequest(
  data: FormData,
  {
    prefill,
    searchParams,
    pitches,
    language,
  }: {
    readonly prefill: Pick<
      ReturnType<typeof playEventPrefillFromSearch>,
      "startsAt" | "endsAt" | "pitchBookingId" | "timeZone"
    >;
    readonly searchParams: URLSearchParams;
    readonly pitches: readonly PublicPitch[];
    readonly language: string;
  },
): { readonly request: CreateRequest } | { readonly problem: PlayRequestProblem } {
  const text = (name: string) => String(data.get(name) ?? "").trim();
  const device = detectDeviceTimezone();
  if (device.kind === "unavailable") return { problem: { key: "deviceTimeUnavailable" } };

  const startsAt = resolvePlayScheduleTime(
    String(data.get("startsAt") ?? ""),
    device.timezone,
    prefill.startsAt,
    searchParams.get("startsAt"),
  );
  const endsValue = String(data.get("endsAt") ?? "");
  const endsAt = endsValue
    ? resolvePlayScheduleTime(
        endsValue,
        device.timezone,
        prefill.endsAt,
        searchParams.get("endsAt"),
      )
    : null;
  if (startsAt.kind !== "OK" || (endsAt && endsAt.kind !== "OK"))
    return { problem: { step: "when", key: "invalidLocalTime" } };
  if (Date.parse(startsAt.iso) <= Date.now())
    return { problem: { step: "when", key: "startInPast" } };

  const refereeUsername = text("refereeUsername");
  if (refereeUsername && !refereeUsernameSchema.safeParse(refereeUsername).success)
    return { problem: { step: "extras", refereeKey: "refereeHandleInvalid" } };

  const placeId = text("placeId") || null;
  const address = placeId ? null : text("address") || null;
  if (!placeId && !address) return { problem: { step: "where", key: "playVenueRequired" } };
  const pinLatitude = data.get("venueLatitude");
  const pinLongitude = data.get("venueLongitude");
  const venuePin =
    !placeId && pinLatitude && pinLongitude
      ? { latitude: Number(pinLatitude), longitude: Number(pinLongitude) }
      : null;
  const venueCountryCode = placeId
    ? pitches.find((pitch) => pitch.place.id === placeId)?.place.countryCode
    : address
      ? countryFromVenueAddress(address, language)
      : null;

  const visibility = data.get("visibility") === "PRIVATE" ? "PRIVATE" : "OPEN";
  const shareKind = data.get("shareKind");
  const shareGroup = shareKind === "HOOMA" || shareKind === "ATHLETES" ? shareKind : null;
  const targetId = text("shareTargetId");
  if (visibility === "OPEN" && shareGroup && !targetId)
    return { problem: { step: "who", key: "playShareChooseTarget" } };

  const pitchSurface = playPitchSurfaceSchema.safeParse(data.get("pitchSurface"));
  if (!pitchSurface.success) return { problem: { step: "match" } };

  const paid = data.get("pitchCost") === "paid";
  const currency = cashCurrencySchema.parse(data.get("pitchCurrency") ?? "TND");
  const amount = text("pitchAmount").replace(",", ".");
  const exponent = currencyMinorUnitExponent[currency];
  const amountMinor = amount ? Math.round(Number(amount) * 10 ** exponent) : undefined;
  if (
    paid &&
    amount &&
    (!/^\d+(?:\.\d+)?$/.test(amount) ||
      (amount.split(".")[1]?.length ?? 0) > exponent ||
      !amountMinor ||
      amountMinor > 100_000_000)
  )
    return { problem: { step: "extras", key: "pitchContributionInvalid" } };

  const frequency = playDisplayFrequencySchema.safeParse(data.get("displayFrequency"));
  return {
    request: {
      title: String(data.get("title")),
      description: String(data.get("description")) || null,
      startsAt: startsAt.iso,
      endsAt: endsAt?.iso ?? null,
      timezone: prefill.pitchBookingId ? prefill.timeZone : device.timezone,
      capacity: data.get("capacity") ? Number(data.get("capacity")) : null,
      waitlistEnabled: true,
      entryFeeMinor: 0,
      currency: "TND",
      communityId: String(data.get("communityId") || "") || null,
      placeId,
      pitchBookingId: prefill.pitchBookingId || null,
      repeatWeeks: 0,
      type: "PLAY",
      venueName: placeId ? null : text("venueName") || null,
      address,
      play: {
        pitchSurface: pitchSurface.data,
        ...(frequency.success && { displayFrequency: frequency.data }),
        ...(visibility === "OPEN" && {
          audience: shareGroup ? { kind: shareGroup, targetId } : { kind: "EVERYONE" },
          ...(data.get("shareToHomeNow") === "on" && { shareToHomeNow: true }),
        }),
        ...(venueCountryCode && { venueCountryCode }),
        ...(venuePin && { venuePin }),
        pitchContribution: paid
          ? { kind: "PAID", ...(amountMinor ? { amountMinor, currency } : {}) }
          : { kind: "FREE" },
        skillLevel: String(data.get("skillLevel")) as "MIXED",
        format: footballFormatSchema.parse(data.get("format")),
        visibility,
        reconfirmationEnabled: data.get("reconfirmation") === "on",
        // The picker sends Yourself or a username, never both.
        ...(data.get("refereeSelf") === "on"
          ? { refereeSelf: true }
          : refereeUsername
            ? { refereeUsername: refereeUsername.replace(/^@/, "").toLowerCase() }
            : {}),
      },
      watch: null,
    },
  };
}
