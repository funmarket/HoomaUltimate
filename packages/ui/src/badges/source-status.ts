import type { BadgeId } from "./registry.js";

export function venueBadges(facts: {
  readonly submissionOrigin: "OWNER" | "FANHUB" | null;
  readonly hasActiveVerifiedOwnership?: boolean;
}): BadgeId[] {
  const { submissionOrigin, hasActiveVerifiedOwnership } = facts;
  const ids: BadgeId[] = [
    submissionOrigin === "OWNER"
      ? "by-owner"
      : submissionOrigin === "FANHUB"
        ? "by-fan"
        : "source-pending",
  ];
  if (hasActiveVerifiedOwnership === true) ids.push("verified-owner");
  else if (submissionOrigin === "OWNER" && hasActiveVerifiedOwnership === false)
    ids.push("owner-unverified");
  return ids;
}

export function publisherBadge(authority: string | null): BadgeId | undefined {
  if (authority === "VERIFIED_PLACE_OWNER") return "venue-published";
  if (authority === "COMMUNITY_PUBLISHER") return "community-published";
}

export function featuredBadge(isFeatured: boolean): BadgeId | undefined {
  return isFeatured ? "featured" : undefined;
}
