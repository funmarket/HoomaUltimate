import { refereeUsernameSchema } from "@hooma/contracts";
import type { RefereeFixtureContext } from "@hooma/contracts/officiating";
import { refereeFixtureHref } from "./referee-center-path";

export function refereeHireHref(username: string) {
  return `/referee/center/desk?${new URLSearchParams({ hireReferee: username })}`;
}

export function refereeHireFixtureHref(context: RefereeFixtureContext, username: string) {
  return `${refereeFixtureHref(context)}?${new URLSearchParams({ hireReferee: username })}`;
}

export function readHireCandidate(search: string): string | undefined {
  const result = refereeUsernameSchema.safeParse(new URLSearchParams(search).get("hireReferee"));
  return result.success ? result.data : undefined;
}
