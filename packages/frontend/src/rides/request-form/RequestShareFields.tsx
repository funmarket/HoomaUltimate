import type { RideRequestForOwner } from "@hooma/contracts/rides";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { RideCommunityChoices } from "../RideCommunityChoices";
import { savedAudienceLabel, type WritableRideRequestAudienceChoice } from "./audience";
import type { useRequestAudience } from "./useRequestAudience";

export function RequestShareFields({
  audience,
  editing,
  existingRequest,
}: {
  readonly audience: ReturnType<typeof useRequestAudience>;
  readonly editing: boolean;
  readonly existingRequest: RideRequestForOwner | null;
}) {
  const { t } = useHoomaTranslation();
  return (
    <section className="ride-group">
      {editing && audience.choice === "SAVED" && existingRequest ? (
        <p className="ride-state">
          {t("rideSharing.retained")}{" "}
          <strong>{savedAudienceLabel(existingRequest, t("rideSharing.everyone"))}</strong>
        </p>
      ) : null}
      <label className="play-field">
        <span>{t("rideSharing.shareWith")}</span>
        <select
          className="play-input"
          value={audience.choice}
          onChange={(event) =>
            audience.choose(event.target.value as WritableRideRequestAudienceChoice)
          }
          aria-describedby="ride-audience-help"
        >
          <option value="GLOBAL">{t("rideSharing.everyone")}</option>
          <option value="ONE" disabled={!audience.communityChoiceAvailable}>
            {t("rideSharing.one")}
          </option>
          <option value="SELECTED" disabled={!audience.selectedChoiceAvailable}>
            {t("rideSharing.selected")}
          </option>
          <option value="ALL_CURRENT" disabled={!audience.communityChoiceAvailable}>
            {t("rideSharing.all")}
          </option>
          {audience.choice === "SAVED" ? (
            <option value="SAVED" disabled>
              {t("rideSharing.retained")}
            </option>
          ) : null}
        </select>
      </label>
      {audience.choice === "SELECTED" ? (
        <RideCommunityChoices
          communities={audience.sharingCommunities}
          selected={audience.selectedCommunityIds}
          onChange={audience.setSelectedCommunityIds}
          disabled={!audience.selectedChoiceAvailable}
        />
      ) : null}
      {audience.choice === "ONE" ? (
        <label className="play-field">
          <span>{t("rideSharing.one")}</span>
          <select
            className="play-input"
            value={audience.selectedMembership ? audience.selectedCommunityId : ""}
            onChange={(event) => {
              audience.setSelectedCommunityId(event.target.value);
              audience.setDirty(true);
            }}
            disabled={!audience.communityChoiceAvailable}
            required
          >
            <option value="">{t("rideSharing.chooseHooma")}</option>
            {audience.memberships.map((community) => (
              <option key={community.id} value={community.id}>
                {community.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <p className="ride-state" id="ride-audience-help">
        {audience.help}
      </p>
    </section>
  );
}
