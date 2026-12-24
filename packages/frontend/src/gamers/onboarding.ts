import type { ProfileResponse } from "@hooma/contracts/profile";
import { request, type HoomaTransport } from "../http";
import { createProfileApi } from "../profile-api";

export function createGamerOnboardingApi(transport: HoomaTransport) {
  const profileApi = createProfileApi(transport);
  return {
    profile: () => profileApi.mine(),
    joinGamers: () =>
      request<ProfileResponse>(transport, "/api/v1/me/profile/identities/gamer", {
        method: "POST",
      }),
  };
}
