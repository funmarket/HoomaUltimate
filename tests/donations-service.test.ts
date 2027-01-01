import assert from "node:assert/strict";
import test from "node:test";
import { DonationError } from "../apps/api/src/modules/donations/domain/donation-error.js";
import { DonationService } from "../apps/api/src/modules/donations/application/donation.service.js";
import type {
  DonationOfferRecord,
  DonationClaimRecord,
  DonationRepository,
  DonationVisibilityReader,
} from "../apps/api/src/modules/donations/application/donation.repository.js";
import type { HelpTaxonomySelectionReader } from "../apps/api/src/modules/help-taxonomy/application/help-taxonomy.repository.js";

const offerRecord: DonationOfferRecord = {
  id: "donation-1",
  createdByUserId: "donor-1",
  publisherCommunityId: null,
  publisherTeamId: null,
  publisherAthletesCommunityId: null,
  audienceScope: "PUBLIC",
  audienceCommunityId: null,
  audienceAthletesCommunityId: null,
  donationType: "SPORT",
  sport: "RUNNING",
  subcategoryId: "shoes",
  needId: "running-shoes",
  taxonomySubcategory: { id: "shoes", slug: "shoes", label: "Shoes" },
  taxonomyNeed: {
    id: "running-shoes",
    slug: "running-shoes",
    label: "Running shoes",
    kind: "PRODUCT",
  },
  title: "Running shoes to give away",
  description: "Clean running shoes, available for a local runner.",
  quantityOffered: 2,
  availableQuantity: 2,
  sizeLabel: "EU 43",
  condition: "GOOD",
  placeId: null,
  city: "Tunis",
  houma: "La Marsa",
  fullAddress: "12 Private Street",
  locationNote: null,
  images: [],
  expiresAt: null,
  status: "OPEN",
  createdAt: new Date("2026-11-29T12:00:00.000Z"),
  updatedAt: new Date("2026-11-29T12:00:00.000Z"),
};

const claimRecord: DonationClaimRecord = {
  id: "claim-1",
  donationOfferId: "donation-1",
  claimantUserId: "claimant-1",
  quantity: 1,
  message: "I can collect tomorrow.",
  status: "PENDING",
  createdAt: new Date("2026-11-29T12:00:00.000Z"),
  updatedAt: new Date("2026-11-29T12:00:00.000Z"),
  acceptedAt: null,
  declinedAt: null,
  withdrawnAt: null,
  fulfilledAt: null,
};

function service(
  overrides: {
    repository?: Partial<DonationRepository>;
    visibility?: Partial<DonationVisibilityReader>;
    taxonomy?: Partial<HelpTaxonomySelectionReader>;
  } = {},
) {
  const repository = {
    create: async () => offerRecord,
    getById: async () => offerRecord,
    getPublic: async () => offerRecord,
    getVisibleToMember: async () => offerRecord,
    listPublic: async () => ({ items: [offerRecord], nextCursor: null }),
    listVisibleToMember: async () => ({ items: [offerRecord], nextCursor: null }),
    createClaim: async () => ({ kind: "CREATED", claim: claimRecord }) as const,
    listClaims: async () => [claimRecord],
    getClaimByClaimant: async () => null,
    acceptClaim: async () => ({
      kind: "ACCEPTED",
      claim: { ...claimRecord, status: "ACCEPTED" } as DonationClaimRecord,
    }),
    declineClaim: async () => ({
      kind: "UPDATED",
      claim: { ...claimRecord, status: "DECLINED" } as DonationClaimRecord,
    }),
    withdrawClaim: async () => ({
      kind: "UPDATED",
      claim: { ...claimRecord, status: "WITHDRAWN" } as DonationClaimRecord,
    }),
    fulfillClaim: async () => ({
      kind: "UPDATED",
      claim: { ...claimRecord, status: "FULFILLED" } as DonationClaimRecord,
    }),
    cancel: async () => ({ ...offerRecord, status: "CANCELLED" as const }),
    pickupAddress: async () => offerRecord.fullAddress,
    expireDue: async () => 0,
    ...overrides.repository,
  } as unknown as DonationRepository;
  const visibility = {
    memberContext: async () => ({ communityIds: [], teamIds: [], athletesCommunityIds: [] }),
    communityRole: async () => null,
    teamResponsibility: async () => null,
    athletesRole: async () => null,
    isCommunityMember: async () => true,
    isAthletesMember: async () => true,
    ...overrides.visibility,
  } as DonationVisibilityReader;
  const taxonomy = {
    findActiveSelection: async () => ({
      subcategory: {
        id: "shoes",
        requestType: "SPORT" as const,
        sport: "RUNNING" as const,
        slug: "shoes",
        label: "Shoes",
      },
      need: {
        id: "running-shoes",
        subcategoryId: "shoes",
        slug: "running-shoes",
        label: "Running shoes",
        kind: "PRODUCT" as const,
        allowsCustomText: false,
      },
    }),
    ...overrides.taxonomy,
  } as HelpTaxonomySelectionReader;
  return new DonationService(
    repository,
    visibility,
    taxonomy,
    undefined,
    () => new Date("2026-11-29T12:00:00.000Z"),
  );
}

const validCreate = {
  publisher: {},
  audience: { scope: "PUBLIC" as const },
  donationType: "SPORT" as const,
  sport: "RUNNING" as const,
  subcategoryId: "shoes",
  needId: "running-shoes",
  title: "Running shoes to give away",
  description: "Clean running shoes, available for a local runner.",
  quantityOffered: 2,
  condition: "GOOD" as const,
  fullAddress: "12 Private Street",
};

test("Donation create verifies the DONATIONS PRODUCT taxonomy and never returns exact address", async () => {
  let selectedSurface = "";
  const result = await service({
    taxonomy: {
      findActiveSelection: async (input) => {
        selectedSurface = input.surface ?? "";
        return {
          subcategory: {
            id: "shoes",
            requestType: "SPORT",
            sport: "RUNNING",
            slug: "shoes",
            label: "Shoes",
          },
          need: {
            id: "running-shoes",
            subcategoryId: "shoes",
            slug: "running-shoes",
            label: "Running shoes",
            kind: "PRODUCT",
            allowsCustomText: false,
          },
        };
      },
    },
  }).create("donor-1", validCreate);

  assert.equal(selectedSurface, "DONATIONS");
  assert.equal("fullAddress" in result, false);
});

test("Donation create rejects taxonomy that is not a product need", async () => {
  const instance = service({
    taxonomy: {
      findActiveSelection: async () => ({
        subcategory: {
          id: "shoes",
          requestType: "SPORT",
          sport: "RUNNING",
          slug: "shoes",
          label: "Shoes",
        },
        need: {
          id: "running-shoes",
          subcategoryId: "shoes",
          slug: "running-shoes",
          label: "Running shoes",
          kind: "COMMUNITY_SUPPORT",
          allowsCustomText: false,
        },
      }),
    },
  });
  await assert.rejects(
    instance.create("donor-1", validCreate),
    (error: unknown) =>
      error instanceof DonationError && error.code === "DONATION_TAXONOMY_INVALID",
  );
});

test("a claimant cannot request their own offer", async () => {
  const instance = service({ repository: { getVisibleToMember: async () => offerRecord } });
  await assert.rejects(
    instance.createClaim("donor-1", "donation-1", { quantity: 1, message: "Please." }),
    (error: unknown) =>
      error instanceof DonationError && error.code === "DONATION_SELF_CLAIM_FORBIDDEN",
  );
});

test("only the offer manager can accept a claim and exhausted quantity fails safely", async () => {
  const instance = service({
    repository: {
      acceptClaim: async () => ({ kind: "INSUFFICIENT_STOCK" }),
    },
  });
  await assert.rejects(
    instance.acceptClaim("stranger", "donation-1", "claim-1"),
    (error: unknown) => error instanceof DonationError && error.code === "DONATION_NOT_FOUND",
  );

  const manager = service({
    visibility: { communityRole: async () => "FOUNDER" },
    repository: {
      getById: async () => ({ ...offerRecord, publisherCommunityId: "community-1" }),
      acceptClaim: async () => ({ kind: "INSUFFICIENT_STOCK" }),
    },
  });
  await assert.rejects(
    manager.acceptClaim("manager", "donation-1", "claim-1"),
    (error: unknown) =>
      error instanceof DonationError && error.code === "DONATION_INSUFFICIENT_STOCK",
  );
});

test("accepted claim pickup address is private and only visible to owner or accepted claimant", async () => {
  const claimant = service({
    repository: {
      getById: async () => offerRecord,
      getClaimByClaimant: async () => ({ ...claimRecord, status: "ACCEPTED" }),
    },
  });
  assert.deepEqual(await claimant.pickupAddress("claimant-1", "donation-1"), {
    fullAddress: "12 Private Street",
  });

  const pendingClaimant = service({
    repository: {
      getById: async () => offerRecord,
      getClaimByClaimant: async () => claimRecord,
    },
  });
  await assert.rejects(
    pendingClaimant.pickupAddress("claimant-1", "donation-1"),
    (error: unknown) => error instanceof DonationError && error.code === "DONATION_NOT_FOUND",
  );
});

test("Squad Donation refusals preserve publisher and audience authorization", async () => {
  const instance = service({ visibility: { isAthletesMember: async () => false } });
  await assert.rejects(
    instance.create("donor-1", {
      ...validCreate,
      publisher: { publisherAthletesCommunityId: "squad-1" },
    }),
    (error: unknown) =>
      error instanceof DonationError &&
      error.code === "DONATION_PUBLISHER_FORBIDDEN" &&
      error.message === "You cannot publish for this Squad",
  );
  await assert.rejects(
    instance.create("donor-1", {
      ...validCreate,
      audience: { scope: "ATHLETES_COMMUNITY", athletesCommunityId: "squad-1" },
    }),
    (error: unknown) =>
      error instanceof DonationError &&
      error.code === "DONATION_AUDIENCE_FORBIDDEN" &&
      error.message === "You must be a member of the selected Squad",
  );
});
