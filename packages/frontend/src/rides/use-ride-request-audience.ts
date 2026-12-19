import { useEffect, useState } from "react";
import type { MeResponse } from "@hooma/contracts";
import { useHoomaFrontend } from "../context";
import type {
  RideRequestAudienceChoice,
  WritableRideRequestAudienceChoice,
} from "./ride-request-payload";

type HoomaMembership = MeResponse["communities"][number];

const communityAudienceCopy = "Join or create a HOOMA to share this Ride request with a community.";

/** The audience choice, the viewer's HOOMA memberships and the rules that gate a community audience. */
export function useRideRequestAudience(editing: boolean) {
  const { api: hoomaApi } = useHoomaFrontend();
  const [audienceChoice, setAudienceChoice] = useState<RideRequestAudienceChoice>("GLOBAL");
  const [audienceDirty, setAudienceDirty] = useState(false);
  const [selectedCommunityId, setSelectedCommunityId] = useState("");
  const [memberships, setMemberships] = useState<HoomaMembership[]>([]);
  const [membershipsFailed, setMembershipsFailed] = useState(false);
  const [loadingMemberships, setLoadingMemberships] = useState(true);

  const hasCommunityMemberships = memberships.length > 0;
  const selectedMembership = memberships.some((community) => community.id === selectedCommunityId);
  // Community choices are selectable only after the lookup has answered with at least one membership.
  const communityChoiceAvailable =
    !loadingMemberships && !membershipsFailed && hasCommunityMemberships;
  // An edit that leaves the audience untouched sends no audience, so a failed lookup never blocks it.
  const communityAudienceInvalid =
    editing && !audienceDirty
      ? false
      : audienceChoice === "SAVED" ||
        (audienceChoice === "ALL_CURRENT" && !communityChoiceAvailable) ||
        (audienceChoice === "ONE" && (!communityChoiceAvailable || !selectedMembership));

  function communityAudienceBlockReason(): string {
    if (membershipsFailed)
      return "Your HOOMAs could not be loaded, so a community audience cannot be saved. Choose Everyone, or reload the page.";
    if (loadingMemberships)
      return "Your HOOMAs are still loading, so a community audience cannot be saved yet.";
    if (!hasCommunityMemberships) return communityAudienceCopy;
    if (audienceChoice === "ONE") return "Choose one HOOMA before saving this Ride request.";
    return "Choose a new audience before saving this Ride request.";
  }

  const audienceHelp = communityAudienceInvalid
    ? communityAudienceBlockReason()
    : membershipsFailed
      ? "Your HOOMAs could not be loaded, so community audiences are unavailable."
      : audienceChoice === "GLOBAL"
        ? "Visible in normal Ride request discovery."
        : audienceChoice === "ONE"
          ? "Only members of the HOOMA you choose can see it."
          : audienceChoice === "ALL_CURRENT"
            ? "Shared with every HOOMA where you are currently a member; the server resolves them when you save."
            : "";

  useEffect(() => {
    let active = true;
    setLoadingMemberships(true);
    void hoomaApi.identity
      .meOptional()
      .then((me) => {
        if (!active) return;
        const rows = me?.communities ?? [];
        setMemberships(rows);
        setMembershipsFailed(false);
        // A chosen HOOMA that is no longer eligible is cleared; another HOOMA is never substituted.
        setSelectedCommunityId((current) =>
          rows.some((community) => community.id === current) ? current : "",
        );
      })
      .catch(() => {
        if (!active) return;
        // The chosen intent is kept, but no community audience can be saved until the lookup succeeds.
        setMemberships([]);
        setMembershipsFailed(true);
      })
      .finally(() => {
        if (active) setLoadingMemberships(false);
      });
    return () => {
      active = false;
    };
  }, [hoomaApi]);

  function chooseAudience(choice: WritableRideRequestAudienceChoice) {
    // Only the explicit choice changes the audience. The chosen HOOMA, if any, is kept until it is ineligible.
    setAudienceChoice(choice);
    setAudienceDirty(true);
  }

  return {
    audienceChoice,
    setAudienceChoice,
    audienceDirty,
    setAudienceDirty,
    selectedCommunityId,
    setSelectedCommunityId,
    memberships,
    membershipsFailed,
    loadingMemberships,
    hasCommunityMemberships,
    selectedMembership,
    communityChoiceAvailable,
    communityAudienceInvalid,
    communityAudienceBlockReason,
    audienceHelp,
    chooseAudience,
  };
}
