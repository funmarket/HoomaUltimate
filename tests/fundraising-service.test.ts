import assert from "node:assert/strict";
import test from "node:test";
import { FundraisingService } from "../apps/api/src/modules/fundraising/application/fundraising.service.js";
import { FundraisingError } from "../apps/api/src/modules/fundraising/domain/fundraising-error.js";
import type {
  FundraiserAuthorityReader,
  FundraiserRecord,
  FundraiserRepository,
} from "../apps/api/src/modules/fundraising/application/fundraising.repository.js";

const campaign = {
  id: "campaign-1",
  createdByUserId: "organizer-1",
  publisherCommunityId: null,
  publisherTeamId: null,
  publisherAthletesCommunityId: null,
  publisherLabel: null,
  audienceScope: "PUBLIC" as const,
  audienceCommunityId: null,
  audienceAthletesCommunityId: null,
  audienceLabel: null,
  category: "OTHER" as const,
  title: "Community project",
  summary: "A practical community improvement project.",
  description: "We are raising money to complete a community improvement project.",
  goalAmountMinor: 10000,
  raisedAmountMinor: 0,
  supporterCount: 0,
  currency: "TND" as const,
  status: "ACTIVE" as const,
  deadline: null,
  cryptoDestination: null,
  media: null,
  createdAt: new Date("2026-11-01T00:00:00.000Z"),
  updatedAt: new Date("2026-11-01T00:00:00.000Z"),
};

function buildService(options: { owner?: boolean; transitions?: string[] } = {}) {
  const transitions = options.transitions ?? [];
  const repository = {
    getById: async () => campaign,
    listContributions: async () => [
      {
        id: "contribution-1",
        fundraiserId: campaign.id,
        supporterUserId: "supporter-1",
        amountMinor: 2500,
        currency: "TND",
        method: "CASH",
        status: "PENDING",
        visibility: "ANONYMOUS",
        idempotencyKey: "intent-0001",
        cryptoReference: null,
        createdAt: new Date("2026-11-02T00:00:00.000Z"),
        updatedAt: new Date("2026-11-02T00:00:00.000Z"),
        confirmedAt: null,
        voidedAt: null,
      },
    ],
    transitionContribution: async (id: string, actor: string, status: string) => {
      transitions.push(`${id}:${actor}:${status}`);
      return {
        kind: "UPDATED",
        contribution: {
          id,
          fundraiserId: campaign.id,
          supporterUserId: "supporter-1",
          amountMinor: 2500,
          currency: "TND",
          method: "CASH",
          status,
          visibility: "ANONYMOUS",
          idempotencyKey: "intent-0001",
          cryptoReference: null,
          createdAt: new Date("2026-11-02T00:00:00.000Z"),
          updatedAt: new Date("2026-11-03T00:00:00.000Z"),
          confirmedAt: new Date("2026-11-03T00:00:00.000Z"),
          voidedAt: null,
        },
      };
    },
  } as unknown as FundraiserRepository;
  const authority: FundraiserAuthorityReader = {
    memberContext: async () => ({ communityIds: [], teamIds: [], athletesCommunityIds: [] }),
    communityRole: async () => null,
    teamResponsibility: async () => null,
    athletesRole: async () => null,
  };
  const ownerAuthority = options.owner
    ? { ...authority, communityRole: async () => null }
    : authority;
  const presentations = { findByUserIds: async () => [] };
  const service = new FundraisingService(
    repository,
    ownerAuthority,
    presentations,
    () => new Date(),
  );
  return { service, transitions };
}

test("only a live Fundraiser manager may confirm a contribution", async () => {
  const { service, transitions } = buildService();
  await assert.rejects(
    service.confirmContribution("someone-else", "campaign-1", "contribution-1", "Cash received"),
    (error: unknown) => error instanceof FundraisingError && error.code === "FUNDRAISER_FORBIDDEN",
  );
  assert.deepEqual(transitions, []);
});

test("a personal Fundraiser creator can confirm, without changing contribution amount", async () => {
  const { service, transitions } = buildService({ owner: true });
  const result = await service.confirmContribution(
    "organizer-1",
    "campaign-1",
    "contribution-1",
    "Cash received in person",
  );
  assert.equal(result.status, "CONFIRMED");
  assert.deepEqual(transitions, ["contribution-1:organizer-1:CONFIRMED"]);
});

test("Squad FundMe official publishing retains authorization and uses Squad wording", async () => {
  const { service } = buildService();
  await assert.rejects(
    service.create("outsider", {
      publisher: { publisherAthletesCommunityId: "squad-1" },
      audience: { scope: "PUBLIC" },
      category: "OTHER",
      title: "Support runners",
      summary: "A community training project.",
      description: "Support the local training group with this fundraising campaign.",
      goalAmountMinor: 10000,
      currency: "TND",
    }),
    (error: unknown) =>
      error instanceof FundraisingError &&
      error.code === "FUNDRAISER_PUBLISHER_FORBIDDEN" &&
      error.message === "You cannot publish for this Squad",
  );
});
