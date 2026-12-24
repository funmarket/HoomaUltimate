import { useEffect, useState } from "react";
import type { DiscoveryNowItem } from "@hooma/contracts/discovery";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useHoomaFrontend } from "../context";
import { request } from "../http";
import { PinIcon } from "../ui/HoomaIcons";
import {
  NowCardFrame,
  nowCardLocale,
  NowCardRideRoute,
  NowCardTime,
  NowCardVenueTitle,
} from "./NowCardPresentation";

const match = "/community-now/hooma-match-day-banner.png";
const ride = "/home-now/ride.webp";
const arena = "/home-now/arena.webp";
const cards = {
  PLAY_EVENT: { label: null, artwork: match, kind: "PLAY_MATCH" },
  WATCH_EVENT: { label: "Watch", artwork: "/home-now/watch.webp", kind: "WATCH_EVENT" },
  TEAM_GAME: { label: "Teams", artwork: "/home-now/teams.webp", kind: "TEAM_GAME" },
  GAMER_MATCH_READY: { label: "Arena", artwork: arena, kind: "GAMER_MATCH_READY" },
  ARENA_CHALLENGE: { label: "Arena", artwork: arena, kind: "ARENA_CHALLENGE" },
  PITCH_RENTAL: {
    label: null,
    artwork: "/community-now/hooma-pitch-fallback.png",
    kind: "PITCH_RENTAL",
  },
  RIDE_OFFERED: { label: null, artwork: ride, kind: "RIDE_OFFERED" },
  RIDE_NEEDED: { label: null, artwork: ride, kind: "RIDE_NEEDED" },
  HELP_REQUEST: { label: "Requests", artwork: "/home-now/requests.webp", kind: "HELP_REQUEST" },
  GEAR_UP_PRODUCT: { label: "Gear Up", artwork: "/home-now/gear-up.webp", kind: "GEAR_UP_PRODUCT" },
  DONATION_OFFER: {
    label: "Donations",
    artwork: "/home-now/donations.webp",
    kind: "DONATION_OFFER",
  },
  FUNDRAISER: { label: "FundMe", artwork: "/home-now/fundme.webp", kind: "FUNDRAISER" },
  PLACE_LISTING: { label: "Places", artwork: "/home-now/places.webp", kind: "PLACE_LISTING" },
} satisfies Record<
  DiscoveryNowItem["activityType"],
  { label: string | null; artwork: string; kind: string }
>;

function useHomeCover(path: string | undefined, isActive: boolean) {
  const { transport } = useHoomaFrontend();
  const [cover, setCover] = useState<{ path: string; url: string; expiresAt: string | null }>();
  useEffect(() => {
    if (!isActive || !path || !/^\/api\/(?:public\/)?v1\//.test(path)) return;
    if (
      cover?.path === path &&
      (cover.expiresAt === null || Date.parse(cover.expiresAt) > Date.now())
    )
      return;
    const controller = new AbortController();
    void request<{ contentUrl: string; expiresAt: string | null }>(transport, path, {
      signal: controller.signal,
    })
      .then((media) => {
        if (controller.signal.aborted) return;
        const url = new URL(media.contentUrl);
        if (url.protocol === "https:" || url.protocol === "http:")
          setCover({ path, url: media.contentUrl, expiresAt: media.expiresAt });
      })
      .catch(() => undefined); // The approved banner already covers an unavailable photo.
    return () => controller.abort();
  }, [path, cover, isActive, transport]);
  return cover?.path === path ? cover?.url : undefined;
}

export function HomeNowCard({
  item,
  isActive,
}: {
  readonly item: DiscoveryNowItem;
  readonly isActive: boolean;
}) {
  const { language, t } = useHoomaTranslation();
  const { t: home } = useHoomaTranslation("home");
  const type = cards[item.activityType];
  const locale = nowCardLocale(language);
  const image =
    useHomeCover(item.coverDeliveryPath, isActive) ??
    item.coverUrl ??
    item.publicVenue?.coverUrl ??
    null;
  const at = item.startsAt;
  const isPlay = item.activityType === "PLAY_EVENT";
  const isRide = item.activityType === "RIDE_OFFERED" || item.activityType === "RIDE_NEEDED";
  const isPitch = item.activityType === "PITCH_RENTAL";
  const place = isRide
    ? item.context.houma
    : (item.publicVenue?.name ??
      item.context.communityName ??
      item.context.houma ??
      item.context.city);
  const state = home(`feed.urgency.${item.urgency}`);
  const label =
    type.label ??
    (isPlay
      ? t("nowBoard.kindPlay")
      : isPitch
        ? t(
            item.sourceLabel === "AWAITING_CONFIRMATION"
              ? "nowBoard.waiting"
              : "nowBoard.kindPitch",
          )
        : t(
            item.activityType === "RIDE_OFFERED" ? "nowBoard.kindRideOffered" : "nowBoard.kindRide",
          ));
  const count = item.fact ? new Intl.NumberFormat(locale).format(item.fact.count) : undefined;
  const fact =
    item.fact?.kind === "SEATS"
      ? item.fact.count === 1
        ? t("nowBoard.rideSeatsOne")
        : t("nowBoard.rideSeats", { seats: count })
      : item.fact?.kind === "PASSENGERS"
        ? item.fact.count === 1
          ? t("nowBoard.rideDemandOne")
          : t("nowBoard.rideDemand", { passengers: count })
        : count;

  return (
    <NowCardFrame
      kind={type.kind}
      label={label}
      href={item.href}
      cover={{
        url: image,
        secondary: item.publicVenue?.coverUrl ?? null,
        fallback: type.artwork,
        lastResort: "/home-now/general.webp",
        lazy: true,
      }}
      copy={{
        shareLink: t("nowBoard.shareLink"),
        linkCopied: t("nowBoard.linkCopied"),
        copyError: t("nowBoard.copyError"),
      }}
    >
      <div className="community-now__details">
        {at ? (
          <NowCardTime
            at={at}
            end={isPitch ? item.endsAt : null}
            locale={locale}
            timeZone={item.timeZone ?? null}
            label={
              isPlay
                ? t("nowBoard.kickoff")
                : isRide
                  ? t("nowBoard.departure")
                  : isPitch
                    ? t("nowBoard.pitchSlot")
                    : state
            }
          />
        ) : null}
        {isRide ? (
          <NowCardRideRoute
            pickup={place}
            destination={item.title}
            caption={t("nowBoard.pickupDestination")}
          />
        ) : isPlay || isPitch ? (
          <>
            <NowCardVenueTitle venue={item.publicVenue?.name ?? null} title={item.title} />
            {!item.publicVenue?.name && place && place !== item.title ? (
              <p className="community-now__place">
                <PinIcon size={20} />
                <bdi>{place}</bdi>
              </p>
            ) : null}
          </>
        ) : (
          <>
            <h3 dir="auto">{item.title}</h3>
            {place && place !== item.title ? (
              <p className="community-now__place">
                <PinIcon size={20} />
                <bdi>{place}</bdi>
              </p>
            ) : null}
          </>
        )}
        {isPlay || fact ? (
          <div className="community-now__facts">
            <span>{fact ?? state}</span>
          </div>
        ) : null}
      </div>
      <div className="community-now__links">
        <a className="hooma-touch-action hooma-touch-action--primary" href={item.href}>
          {isPlay
            ? t("nowBoard.viewGame")
            : isRide
              ? t("nowBoard.openRide")
              : isPitch
                ? t("nowBoard.viewPitch")
                : home("feed.openActivity")}
        </a>
      </div>
    </NowCardFrame>
  );
}
