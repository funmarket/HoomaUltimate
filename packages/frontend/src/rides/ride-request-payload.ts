import type {
  RideRequestAudienceCommand,
  RideEndpointPolicy,
  RideRequestCreateInput,
  RideRequestUpdateInput,
  RidePickupInput,
} from "@hooma/contracts/rides";
import { buildRideRequestCompensationTerms } from "./RideCompensationFields";
import type { RideCompensationFormState } from "./RideCompensationFields";
import { destinationInput, toIsoDateTime, type DestinationFormState } from "./ride-view-model";

export type RideRequestAudienceChoice = "GLOBAL" | "ONE" | "ALL_CURRENT" | "SAVED";
export type WritableRideRequestAudienceChoice = Exclude<RideRequestAudienceChoice, "SAVED">;

export function buildRideRequestAudience(
  choice: WritableRideRequestAudienceChoice,
  selectedCommunityId: string,
): RideRequestAudienceCommand {
  if (choice === "ONE") {
    return { scope: "COMMUNITY", selection: "ONE", communityId: selectedCommunityId };
  }
  if (choice === "ALL_CURRENT") {
    return { scope: "COMMUNITY", selection: "ALL_CURRENT" };
  }
  return { scope: "GLOBAL" };
}

export function writableAudienceChoice(
  choice: RideRequestAudienceChoice,
): WritableRideRequestAudienceChoice {
  if (choice === "SAVED") {
    throw new Error("Choose a new Ride request audience before replacing the saved audience");
  }
  return choice;
}

/** The form values both create and edit read. `pickup` is omitted when an edit keeps the stored pickup. */
export interface RideRequestDraftValues {
  readonly context: RideRequestCreateInput["context"];
  readonly destination: DestinationFormState;
  readonly pickupAreaLabel: string;
  readonly pickup: { readonly value: RidePickupInput | null } | undefined;
  readonly desiredDepartureAt: string;
  readonly passengerCount: string;
  readonly compensation: RideCompensationFormState;
  readonly note: string;
  readonly expiresAt: string;
}

export interface RideRequestAudienceDraft {
  readonly choice: RideRequestAudienceChoice;
  readonly communityId: string;
}

function baseInput(draft: RideRequestDraftValues) {
  return {
    context: draft.context,
    destination: destinationInput(draft.destination),
    pickupAreaLabel: draft.pickupAreaLabel.trim(),
    ...(draft.pickup ? { pickupLocation: draft.pickup.value } : {}),
    desiredDepartureAt: toIsoDateTime(draft.desiredDepartureAt),
    passengerCount: Number(draft.passengerCount),
    compensationTerms: buildRideRequestCompensationTerms(draft.compensation),
    note: draft.note.trim() || null,
    expiresAt: toIsoDateTime(draft.expiresAt),
  };
}

/** An edit sends an audience only when the owner changed it. */
export function buildRideRequestUpdateInput(
  draft: RideRequestDraftValues,
  audience: RideRequestAudienceDraft | null,
): RideRequestUpdateInput {
  return {
    ...baseInput(draft),
    ...(audience
      ? {
          audience: buildRideRequestAudience(
            writableAudienceChoice(audience.choice),
            audience.communityId,
          ),
        }
      : {}),
  } satisfies RideRequestUpdateInput;
}

/** A create always carries its audience; the leg and endpoint policy only when the shortcut set them. */
export function buildRideRequestCreateInput(
  draft: RideRequestDraftValues,
  audience: RideRequestAudienceDraft,
  journey: {
    readonly matchDayLeg: "TO_GAME" | "OFF_GAME" | null;
    readonly endpointPolicy: RideEndpointPolicy | null;
  },
): RideRequestCreateInput {
  return {
    ...baseInput(draft),
    ...(journey.matchDayLeg ? { matchDayLeg: journey.matchDayLeg } : {}),
    ...(journey.endpointPolicy ? { endpointPolicy: journey.endpointPolicy } : {}),
    audience: buildRideRequestAudience(
      writableAudienceChoice(audience.choice),
      audience.communityId,
    ),
  } satisfies RideRequestCreateInput;
}
