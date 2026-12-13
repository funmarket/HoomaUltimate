import type { ReactNode } from "react";
import { HomeGatewayGrid } from "./home/HomeGatewayGrid.js";
import { useHoomaTranslation } from "./i18n/instance.js";

export { HoomaAccountHeader } from "./account/HoomaAccountHeader.js";
export type {
  HoomaAccountHeaderProps,
  HoomaAccountIdentityAction,
  HoomaAccountLanguageControl,
  HoomaAccountMenuItem,
  HoomaAccountMenuSection,
  HoomaAccountUser,
} from "./account/HoomaAccountHeader.js";
export {
  AccountMenuChevronIcon,
  AccountMenuLanguageIcon,
  AccountMenuSettingsIcon,
  AccountMenuShieldIcon,
  AccountMenuUserIcon,
  AccountMenuWhistleIcon,
} from "./account/account-menu-icons.js";
export { anchoredPopoverGeometry, useAnchoredPopover } from "./overlay/anchored-popover.js";
export type {
  AnchoredPopoverBinding,
  AnchoredPopoverOptions,
  AnchoredPopoverPointerOptions,
} from "./overlay/anchored-popover.js";
export { HoomaBottomNav, PRIMARY_NAV_ITEMS } from "./navigation/HoomaBottomNav.js";
export type { HoomaBottomNavProps } from "./navigation/HoomaBottomNav.js";
export { YellowCardIcon } from "./cards/YellowCardIcon.js";
export type { YellowCardIconProps } from "./cards/YellowCardIcon.js";
export { AppearanceSettings } from "./settings/AppearanceSettings.js";
export type { AppearanceChoice } from "./settings/AppearanceSettings.js";
export { HomeGatewayCard } from "./home/HomeGatewayCard.js";
export { HomeGatewayGrid } from "./home/HomeGatewayGrid.js";
export type { HomeGatewayGridProps } from "./home/HomeGatewayGrid.js";
export { HoomaNowFeed } from "./home/HoomaNowFeed.js";
export type { HoomaNowFeedItem, HoomaNowFeedProps, HoomaNowUrgency } from "./home/HoomaNowFeed.js";
export { HOME_GATEWAYS } from "./home/home-gateways.js";
export type { HomeGatewayId, HomeGatewayItem } from "./home/home-gateways.js";
export { TeamDiscoveryCard } from "./teams/TeamDiscoveryCard.js";
export type { TeamDiscoveryCardProps } from "./teams/TeamDiscoveryCard.js";
export { TeamMatchCard } from "./teams/TeamMatchCard.js";
export type { TeamMatchCardProps, TeamMatchCardSide } from "./teams/TeamMatchCard.js";
export { TeamOfferCard } from "./teams/TeamOfferCard.js";
export type { TeamOfferCardProps } from "./teams/TeamOfferCard.js";
export { TeamManagementHeader } from "./teams/TeamManagementHeader.js";
export type { TeamManagementHeaderProps } from "./teams/TeamManagementHeader.js";
export { TeamExpandIcon, TeamPeopleIcon, TeamPinIcon } from "./teams/TeamCardIcons.js";
export { TeamBadge, TeamBanner } from "./teams/TeamMedia.js";
export type { TeamBadgeProps, TeamBannerProps } from "./teams/TeamMedia.js";
export { PickupMatchCard } from "./play/PickupMatchCard.js";
export { WATCH_COLLECTOR_TICKET_MASTER } from "./brand/watch-assets.js";
export { UserAvatar } from "./media/UserAvatar.js";
export { MediaUploadField } from "./media/MediaUploadField.js";
export type { MediaPreview, MediaUploadFieldProps } from "./media/MediaUploadField.js";
export { MediaGalleryEditor } from "./media/MediaGalleryEditor.js";
export type {
  MediaGalleryEditorProps,
  MediaGalleryItem,
  MediaReorderDirection,
} from "./media/MediaGalleryEditor.js";

const HOME_GATEWAY_TYPOGRAPHY = `
.home-gateway-title {
  font-family: Georgia, 'Times New Roman', serif;
  line-height: .94;
  letter-spacing: -.045em;
}
`;

export interface FoundationShellProps {
  readonly surface: "Web" | "Telegram";
  readonly children?: ReactNode;
}
export function FoundationShell({ surface, children }: FoundationShellProps) {
  return (
    <main className="foundation-shell">
      <header>
        <p className="eyebrow">{surface}</p>
        <h1>HOOMA</h1>
      </header>
      <section className="shell-content">{children}</section>
    </main>
  );
}
export interface HomeGatewayProps {
  readonly onNavigate?: (href: string) => void;
}
export function HomeGateway({ onNavigate }: HomeGatewayProps) {
  const { t } = useHoomaTranslation("home");
  return (
    <>
      <style>{HOME_GATEWAY_TYPOGRAPHY}</style>
      <section>
        <div className="hooma-lane--content">
          <p className="eyebrow">{t("hero.eyebrow")}</p>
          <h2 className="home-gateway-title">{t("hero.title")}</h2>
        </div>
        <div className="hooma-lane--nav">
          <HomeGatewayGrid {...(onNavigate ? { onNavigate } : {})} />
        </div>
      </section>
    </>
  );
}
export * from "./i18n/index.js";
export * from "./lazy/lazy-with-reload.js";
