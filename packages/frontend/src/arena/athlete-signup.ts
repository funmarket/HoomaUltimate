import type { AthletesSport } from "@hooma/contracts/athletes";
import type { ProfileResponse } from "@hooma/contracts/profile";
import { request, type HoomaTransport } from "../http";
import { createArenaEnrollmentApi } from "./arena-enrollment-api";

export { sports as athleteSports } from "../athletes/sports";

/** For a member who certified they are 16 or older: saves the private Arena enrollment, then shows the member as an Athlete on their profile. */
export async function joinAsAthlete(
  transport: HoomaTransport,
  sports: readonly AthletesSport[],
): Promise<void> {
  await createArenaEnrollmentApi(transport).save({
    privateConsent: true,
    over16: true,
    sports: [...sports],
  });
  await request<ProfileResponse>(transport, "/api/v1/me/profile/identities/athlete", {
    method: "POST",
  });
}
