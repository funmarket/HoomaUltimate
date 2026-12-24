export type BadgeCategory = "source-status" | "achievement";

export interface BadgeArtwork {
  readonly category: BadgeCategory;
  readonly pin: string;
  readonly expanded: string;
  readonly labelKey: string;
}

export type BadgeId =
  | "by-owner"
  | "by-fan"
  | "source-pending"
  | "verified-owner"
  | "owner-unverified"
  | "venue-published"
  | "community-published"
  | "featured";

export function badgeArtwork(id: BadgeId): BadgeArtwork {
  const path = `/badges/source-status/${id}`;
  return {
    category: "source-status",
    pin: `${path}-pin.svg`,
    expanded: `${path}-badge.svg`,
    labelKey: `badges.${id}`,
  };
}
