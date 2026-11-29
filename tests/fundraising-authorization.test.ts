import assert from "node:assert/strict";
import test from "node:test";
import { canManageFundraiser } from "../apps/api/src/modules/fundraising/application/fundraising-authorization.js";
import type {
  FundraiserAuthorityReader,
  FundraiserRecord,
} from "../apps/api/src/modules/fundraising/application/fundraising.repository.js";

const base = {
  id: "fundraiser-1",
  createdByUserId: "creator-1",
  publisherCommunityId: null,
  publisherTeamId: null,
  publisherAthletesCommunityId: null,
  audienceScope: "PUBLIC" as const,
  audienceCommunityId: null,
  audienceAthletesCommunityId: null,
};

function authority(overrides: Partial<FundraiserAuthorityReader> = {}): FundraiserAuthorityReader {
  return {
    memberContext: async () => ({ communityIds: [], teamIds: [], athletesCommunityIds: [] }),
    communityRole: async () => null,
    teamResponsibility: async () => null,
    athletesRole: async () => null,
    ...overrides,
  };
}

test("personal Fundraisers are managed only by their creator", async () => {
  assert.equal(await canManageFundraiser(authority(), "creator-1", base as FundraiserRecord), true);
  assert.equal(
    await canManageFundraiser(authority(), "other-user", base as FundraiserRecord),
    false,
  );
});

test("Fundraiser manager authority follows live Community, Team and Athletes roles", async () => {
  const community = { ...base, publisherCommunityId: "community-1" } as FundraiserRecord;
  const team = { ...base, publisherTeamId: "team-1" } as FundraiserRecord;
  const athletes = { ...base, publisherAthletesCommunityId: "athletes-1" } as FundraiserRecord;
  assert.equal(
    await canManageFundraiser(
      authority({ communityRole: async () => "COACH" }),
      "organizer",
      community,
    ),
    true,
  );
  assert.equal(
    await canManageFundraiser(
      authority({ teamResponsibility: async () => "ASSISTANT" }),
      "organizer",
      team,
    ),
    false,
  );
  assert.equal(
    await canManageFundraiser(
      authority({ athletesRole: async () => "MODERATOR" }),
      "organizer",
      athletes,
    ),
    true,
  );
  assert.equal(await canManageFundraiser(authority(), "former-coach", community), false);
});
