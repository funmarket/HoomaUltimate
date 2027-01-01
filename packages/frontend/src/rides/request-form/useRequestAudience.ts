import { useEffect, useState } from "react";
import type { MeResponse } from "@hooma/contracts";
import type { RideRequestForOwner } from "@hooma/contracts/rides";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useHoomaFrontend } from "../../context";
import { rideCommunityKey } from "../RideCommunityChoices";
import type {
  HoomaMembership,
  RideRequestAudienceChoice,
  WritableRideRequestAudienceChoice,
} from "./audience";

/** Who a Ride request is shared with: the member's HOOMAs, their choice and whether it can be saved. */
export function useRequestAudience({
  editing,
  existingRequest,
}: {
  readonly editing: boolean;
  readonly existingRequest: RideRequestForOwner | null;
}) {
  const { t } = useHoomaTranslation();
  const { api: hoomaApi } = useHoomaFrontend();
  const [audienceChoice, setAudienceChoice] = useState<RideRequestAudienceChoice>("GLOBAL");
  const [selectedCommunityIds, setSelectedCommunityIds] = useState<string[]>([]);
  const [athleteMemberships, setAthleteMemberships] = useState<MeResponse["athletesCommunities"]>(
    [],
  );
  const [audienceDirty, setAudienceDirty] = useState(false);
  const [selectedCommunityId, setSelectedCommunityId] = useState("");
  const [memberships, setMemberships] = useState<HoomaMembership[]>([]);
  const [membershipsFailed, setMembershipsFailed] = useState(false);
  const [loadingMemberships, setLoadingMemberships] = useState(true);
  const sharingCommunities = [
    ...memberships,
    ...athleteMemberships.map((community) => ({ ...community, kind: "ATHLETES" as const })),
  ];
  const hasCommunityMemberships = memberships.length > 0;
  const selectedMembership = memberships.some((community) => community.id === selectedCommunityId);
  // Community choices are selectable only after the lookup has answered with at least one membership.
  const selectedChoiceAvailable =
    !loadingMemberships && !membershipsFailed && sharingCommunities.length > 0;
  const communityChoiceAvailable =
    !loadingMemberships && !membershipsFailed && hasCommunityMemberships;
  // An edit that leaves the audience untouched sends no audience, so a failed lookup never blocks it.
  const communityAudienceInvalid =
    editing && !audienceDirty
      ? false
      : audienceChoice === "SAVED" ||
        (audienceChoice === "ALL_CURRENT" && !communityChoiceAvailable) ||
        (audienceChoice === "SELECTED" &&
          (!selectedChoiceAvailable || !selectedCommunityIds.length)) ||
        (audienceChoice === "ONE" && (!communityChoiceAvailable || !selectedMembership));

  function communityAudienceBlockReason(): string {
    if (membershipsFailed) return t("rideSharing.loadedFailed");
    if (loadingMemberships) return t("rideSharing.loading");
    if (audienceChoice === "SELECTED")
      return t(selectedChoiceAvailable ? "rideSharing.required" : "rideSharing.join");
    if (!hasCommunityMemberships) return t("rideSharing.joinHooma");
    return t("rideSharing.requiredHooma");
  }

  const audienceHelp = communityAudienceInvalid
    ? communityAudienceBlockReason()
    : membershipsFailed
      ? t("rideSharing.loadedFailed")
      : audienceChoice === "GLOBAL"
        ? t("rideSharing.publicHelp")
        : audienceChoice === "ONE"
          ? t("rideSharing.selectedHoomaHelp")
          : audienceChoice === "SELECTED"
            ? t("rideSharing.selectedHelp")
            : audienceChoice === "ALL_CURRENT"
              ? t("rideSharing.allHelp")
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
        const athletes = me?.athletesCommunities ?? [];
        setAthleteMemberships(athletes);
        const eligible = new Set([
          ...rows.map(rideCommunityKey),
          ...athletes.map((community) => rideCommunityKey({ ...community, kind: "ATHLETES" })),
        ]);
        setSelectedCommunityIds((ids) => ids.filter((id) => eligible.has(id)));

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
        setAthleteMemberships([]);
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
    if (
      choice === "SELECTED" &&
      !audienceDirty &&
      existingRequest?.audience.scope === "COMMUNITY"
    ) {
      const allowed = new Set(sharingCommunities.map(rideCommunityKey));
      setSelectedCommunityIds(
        existingRequest.audience.communities
          .map(rideCommunityKey)
          .filter((key) => allowed.has(key)),
      );
    }
    setAudienceChoice(choice);
    setAudienceDirty(true);
  }

  return {
    choice: audienceChoice,
    setChoice: setAudienceChoice,
    dirty: audienceDirty,
    setDirty: setAudienceDirty,
    choose: chooseAudience,
    help: audienceHelp,
    invalid: communityAudienceInvalid,
    blockReason: communityAudienceBlockReason,
    selectedCommunityId,
    setSelectedCommunityId,
    selectedCommunityIds,
    setSelectedCommunityIds,
    selectedMembership,
    memberships,
    sharingCommunities,
    selectedChoiceAvailable,
    communityChoiceAvailable,
  };
}
