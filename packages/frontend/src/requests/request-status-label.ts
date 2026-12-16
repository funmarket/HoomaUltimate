import type { HelpRequest, HelpRequestResponse } from "@hooma/contracts/requests";
import type { CommunityTranslator } from "../communities/use-community-text";

const REQUEST_STATUS_KEYS = {
  OPEN: "openStatus",
  IN_PROGRESS: "inProgressStatus",
  FULFILLED: "fulfilledStatus",
  CANCELLED: "cancelledStatus",
  EXPIRED: "expiredStatus",
  PENDING: "pendingStatus",
  ACCEPTED: "acceptedStatus",
  DECLINED: "declinedStatus",
  WITHDRAWN: "withdrawnStatus",
} as const satisfies Record<HelpRequest["status"] | HelpRequestResponse["status"], string>;

export function requestStatusLabel(
  t: CommunityTranslator,
  status: HelpRequest["status"] | HelpRequestResponse["status"],
) {
  return t(REQUEST_STATUS_KEYS[status]);
}
