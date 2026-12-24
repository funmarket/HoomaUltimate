import type { BadgeId } from "./registry.js";

export function venueBadge(facts: {
  readonly submissionOrigin: "OWNER" | "FANHUB" | null;
  readonly hasActiveVerifiedOwnership?: boolean;
}): BadgeId {
  const { submissionOrigin, hasActiveVerifiedOwnership } = facts;
  if (hasActiveVerifiedOwnership === true) return "verified-owner";
  if (submissionOrigin === "OWNER")
    return hasActiveVerifiedOwnership === false ? "owner-unverified" : "by-owner";
  return submissionOrigin === "FANHUB" ? "by-fan" : "source-pending";
}

export function publisherBadge(authority: string | null): BadgeId | undefined {
  if (authority === "VERIFIED_PLACE_OWNER") return "venue-published";
  if (authority === "COMMUNITY_PUBLISHER") return "community-published";
}

export function featuredBadge(isFeatured: boolean): BadgeId | undefined {
  return isFeatured ? "featured" : undefined;
}
