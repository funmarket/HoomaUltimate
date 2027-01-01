import type {
  VenueAvailabilityQuery,
  VenueAvailabilityDaysQuery,
  VenueBookingInput,
  VenueBookingQuery,
  VenueBookingUpdate,
  VenueBookingRequestInput,
  VenueExtensionPreviewInput,
  VenueBookingRequestUpdate,
  VenueBrowseQuery,
  VenueListingCreate,
  VenueHostDecision,
  VenueHostRequest,
  VenueKind,
  VenueListingUpdate,
  VenueQuoteInput,
  VenueOpenMatchUpdate,
  VenueOpenMatchJoin,
  VenueOpenMatchShare,
  VenueOpenMatchGroupQuery,
  VenueGymVisitInput,
  VenueCreditReserveInput,
} from "@hooma/contracts/venues";
import { venueGuestQuestions, venueGymAccess } from "@hooma/contracts/venues";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { VenueBookingNotificationWriter } from "../../notifications/boundary/venue-booking-notifications.js";
import type {
  UserPresentationReader,
  UsernameReader,
} from "../../identity/application/user-presentation.reader.js";
import type { VenuePlacesReader } from "../../places/boundary/venue-places.reader.js";
import {
  candidateVenueSlots,
  toVenueSlot,
  venueOptionFacts,
  venueSlotAvailable,
} from "../domain/venue-availability.js";
import {
  listVenueConflicts,
  saveVenueQuote,
} from "../infrastructure/venue-availability.persistence.js";
import {
  requestVenueBookingChange,
  previewVenueBookingExtension,
  decideVenueBookingChange,
} from "../infrastructure/venue-booking-requests.persistence.js";
import {
  bookVenue,
  bookingRequestsInclude,
  bookingSummary,
  changeVenueBooking,
  getVenueBooking,
  listVenueBookings,
} from "../infrastructure/venue-bookings.persistence.js";
import {
  browseVenueListings,
  getVenueListing,
  venuePageSize,
} from "../infrastructure/venue-listings.persistence.js";
import {
  createVenueListing,
  editVenueListing,
  eligibleVenuePlace,
  listPlaceResources,
} from "../infrastructure/venue-management.persistence.js";

import {
  listVenueOpenMatches,
  getVenueOpenMatch,
  listJoinedVenueMatches,
  updateVenueOpenMatch,
  joinVenueOpenMatch,
  inviteToVenueOpenMatch,
  leaveVenueOpenMatch,
  shareVenueOpenMatch,
  listVenueOpenMatchShares,
  listCommunityOpenMatches,
  venueOpenMatchParticipantAnswers,
} from "../infrastructure/venue-open-matches.persistence.js";

import {
  requireVenueGroupMember,
  type VenueGroupMembershipReader,
} from "./venue-group-membership.reader.js";

import { classCreditSource } from "../infrastructure/venue-credit-eligibility.persistence.js";
import {
  holdingVenueBooking,
  lockVenueMember,
} from "../infrastructure/venue-booking-holds.persistence.js";
import {
  decideVenueHostRequest,
  getVenueHostRequest,
  listVenueHostRequests,
  type VenueHostRequestRow,
} from "../infrastructure/venue-hosting.persistence.js";
import { recordGymVisit } from "../infrastructure/venue-gym-visits.persistence.js";
import { VenueError } from "../domain/venue-error.js";
import { lockVenueWriting } from "../infrastructure/venue-management.persistence.js";
import { venueBookingWhistleParties } from "../infrastructure/venue-booking-whistle.persistence.js";

const readSnapshot = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead };
const readCommitted = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted };

export class VenuesService {
  constructor(
    private readonly db: PrismaClient,
    private readonly places: VenuePlacesReader,
    private readonly notify: VenueBookingNotificationWriter,
    private readonly now: () => Date = () => new Date(),
    private readonly groupMembership?: VenueGroupMembershipReader,
    private readonly people?: UserPresentationReader & UsernameReader,
  ) {}

  browse(query: VenueBrowseQuery) {
    return this.db.$transaction((tx) => browseVenueListings(tx, this.places, query), readSnapshot);
  }

  detail(id: string, ownerId?: string) {
    return this.db.$transaction(
      (tx) => getVenueListing(tx, this.places, id, ownerId),
      readSnapshot,
    );
  }

  availability(id: string, query: VenueAvailabilityQuery) {
    return this.db.$transaction(async (tx) => {
      const listing = await getVenueListing(tx, this.places, id);
      const facts = venueOptionFacts(listing, query.optionId);
      const candidates = candidateVenueSlots(listing, facts, query, this.now());
      const conflicts = venueGymAccess(facts.option.unit)
        ? []
        : await listVenueConflicts(tx, facts.resourceKey, candidates, this.now());
      return candidates.map((slot) =>
        toVenueSlot(slot, venueSlotAvailable(slot, facts, query.quantity, conflicts)),
      );
    }, readSnapshot);
  }

  availabilityDays(id: string, query: VenueAvailabilityDaysQuery) {
    return this.db.$transaction(async (tx) => {
      const listing = await getVenueListing(tx, this.places, id);
      const facts = venueOptionFacts(listing, query.optionId);
      const now = this.now();
      const days = Array.from({ length: query.days }, (_, offset) => {
        const date = new Date(Date.parse(query.date) + offset * 86_400_000)
          .toISOString()
          .slice(0, 10);
        return { date, candidates: candidateVenueSlots(listing, facts, { ...query, date }, now) };
      });
      // Read overlapping reservations once for the entire bounded date rail.
      const conflicts = venueGymAccess(facts.option.unit)
        ? []
        : await listVenueConflicts(
            tx,
            facts.resourceKey,
            days.flatMap(({ candidates }) => candidates),
            now,
          );
      return days
        .filter(({ candidates }) =>
          candidates.some((slot) => venueSlotAvailable(slot, facts, query.quantity, conflicts)),
        )
        .map(({ date }) => date);
    }, readSnapshot);
  }

  async quote(id: string, input: VenueQuoteInput) {
    if (input.creditSourceId)
      throw new VenueError(400, "VENUE_CREDIT_UNAVAILABLE", "Use your confirmed class pack");
    return this.db.$transaction(async (tx) => {
      const listing = await getVenueListing(tx, this.places, id);
      return saveVenueQuote(tx, listing, input, this.now());
    }, readCommitted);
  }

  async listPlaces(userId: string, kind: VenueKind, after?: string, query?: string) {
    const where = eligibleVenuePlace(this.places, userId, kind);
    const matches = await this.places.list(
      this.db,
      query
        ? {
            AND: [
              where,
              {
                OR: [
                  { name: { contains: query, mode: "insensitive" } },
                  { city: { contains: query, mode: "insensitive" } },
                  { address: { contains: query, mode: "insensitive" } },
                ],
              },
            ],
          }
        : where,
      after,
    );
    const places = matches.slice(0, venuePageSize);
    return { places, nextCursor: matches.length > venuePageSize ? places.at(-1)!.id : null };
  }

  placeResources(userId: string, placeId: string, kind: VenueKind, editingListingId?: string) {
    return this.db.$transaction(
      (tx) => listPlaceResources(tx, this.places, userId, placeId, kind, editingListingId),
      readSnapshot,
    );
  }

  mine(userId: string, after?: string) {
    return this.db.$transaction(
      (tx) => browseVenueListings(tx, this.places, { after }, userId),
      readSnapshot,
    );
  }

  create(userId: string, { creationKey, ...input }: VenueListingCreate) {
    return this.db.$transaction(
      (tx) =>
        createVenueListing(tx, this.places, this.notify, userId, input, this.now(), creationKey),
      readCommitted,
    );
  }

  async hostRequests(userId: string, after?: string) {
    const page = await this.db.$transaction(
      (tx) => listVenueHostRequests(tx, this.places, userId, after),
      readSnapshot,
    );
    return { ...page, requests: await this.withPublishers(page.requests) };
  }

  async hostRequest(userId: string, listingId: string) {
    const row = await this.db.$transaction(
      (tx) => getVenueHostRequest(tx, this.places, userId, listingId),
      readSnapshot,
    );
    return (await this.withPublishers([row]))[0]!;
  }

  async decideHostRequest(userId: string, listingId: string, input: VenueHostDecision) {
    const row = await this.db.$transaction(
      (tx) =>
        decideVenueHostRequest(tx, this.notify, this.places, userId, listingId, input, this.now()),
      readCommitted,
    );
    return (await this.withPublishers([row]))[0]!;
  }

  private async withPublishers(rows: VenueHostRequestRow[]): Promise<VenueHostRequest[]> {
    const ids = [...new Set(rows.map(({ publisherUserId }) => publisherUserId))];
    const people = new Map(
      (ids.length ? ((await this.people?.findByUserIds(ids)) ?? []) : []).map((person) => [
        person.userId,
        person,
      ]),
    );
    return rows.map(({ listing, publisherUserId }) => {
      const person = people.get(publisherUserId);
      return {
        listing,
        publisher: person
          ? {
              displayName: person.displayName,
              username: person.username,
              photoUrl: person.photoUrl,
            }
          : null,
      };
    });
  }

  update(userId: string, id: string, input: VenueListingUpdate) {
    return this.db.$transaction(
      (tx) =>
        editVenueListing(
          tx,
          this.places,
          this.notify,
          userId,
          id,
          input.revision,
          input.listing,
          this.now(),
        ),
      readCommitted,
    );
  }

  booking(userId: string, id: string) {
    return this.db.$transaction(
      (tx) => getVenueBooking(tx, this.places, userId, id, this.now()),
      readSnapshot,
    );
  }

  /** The booker or a manager reads the booking's Whistle; posting ends with the booking. */
  async requireBookingWhistle(userId: string, id: string, action: "read" | "post") {
    const { booking } = await this.booking(userId, id);
    if (action === "post") this.requireOpenBooking(booking.status, booking.endsAt);
  }

  async bookingWhistleRecipients(tx: Prisma.TransactionClient, userId: string, id: string) {
    const found = await venueBookingWhistleParties(tx, this.places, id, this.now());
    if (!found) throw new VenueError(404, "VENUE_BOOKING_NOT_FOUND", "Booking not found");
    // The same lock every listing and booking write takes, then a fresh look at both.
    await lockVenueWriting(tx, this.places, found.listingId);
    const { booking, viewerRole } = await getVenueBooking(tx, this.places, userId, id, this.now());
    this.requireOpenBooking(booking.status, booking.endsAt);
    const parties = await venueBookingWhistleParties(tx, this.places, id, this.now());
    const told = viewerRole === "CUSTOMER" ? parties!.managerIds : [parties!.bookerId];
    return told.filter((recipientId) => recipientId !== userId);
  }

  private requireOpenBooking(status: string, endsAt: string) {
    const live = (status === "PENDING" || status === "CONFIRMED") && new Date(endsAt) > this.now();
    if (!live) throw new VenueError(409, "VENUE_BOOKING_CLOSED", "This booking is closed");
  }

  bookings(userId: string, query: VenueBookingQuery) {
    return this.db.$transaction(
      (tx) => listVenueBookings(tx, this.places, userId, query, this.now()),
      readSnapshot,
    );
  }

  book(userId: string, id: string, input: VenueBookingInput) {
    return this.db.$transaction(
      (tx) => bookVenue(tx, this.notify, this.places, userId, id, input, this.now),
      readCommitted,
    );
  }

  openMatches(listingId: string) {
    return this.db.$transaction(
      (tx) => listVenueOpenMatches(tx, this.places, listingId, this.now()),
      readSnapshot,
    );
  }
  joinedOpenMatches(userId: string) {
    return this.db.$transaction(
      (tx) => listJoinedVenueMatches(tx, userId, this.now()),
      readSnapshot,
    );
  }
  updateOpenMatch(userId: string, id: string, input: VenueOpenMatchUpdate) {
    return this.db.$transaction(
      (tx) => updateVenueOpenMatch(tx, this.places, userId, id, input, this.now()),
      readCommitted,
    );
  }
  openMatch(userId: string, id: string) {
    return this.db.$transaction(
      (tx) => getVenueOpenMatch(tx, this.places, userId, id, this.now()),
      readSnapshot,
    );
  }
  async inviteToOpenMatch(userId: string, id: string, username: string) {
    const person = await this.people?.findByUsername(username.replace(/^@/, ""));
    if (!person) throw new VenueError(404, "VENUE_MEMBER_NOT_FOUND", "No member has this username");
    await this.db.$transaction(
      (tx) =>
        inviteToVenueOpenMatch(tx, this.places, this.notify, userId, id, person.userId, this.now()),
      readCommitted,
    );
    const { displayName, username: name, photoUrl } = person;
    return { invited: { displayName, username: name, photoUrl } };
  }
  joinOpenMatch(userId: string, id: string, input: VenueOpenMatchJoin) {
    return this.db.$transaction(
      (tx) => joinVenueOpenMatch(tx, this.places, this.notify, userId, id, input, this.now()),
      readCommitted,
    );
  }
  leaveOpenMatch(userId: string, id: string) {
    return this.db.$transaction(
      (tx) => leaveVenueOpenMatch(tx, this.places, this.notify, userId, id, this.now()),
      readCommitted,
    );
  }
  async shareOpenMatch(userId: string, id: string, input: VenueOpenMatchShare) {
    if (input.shared) await requireVenueGroupMember(this.groupMembership, userId, input);
    return this.db.$transaction(
      (tx) => shareVenueOpenMatch(tx, this.places, userId, id, input, this.now()),
      readCommitted,
    );
  }
  openMatchShares(userId: string, id: string) {
    return this.db.$transaction((tx) => listVenueOpenMatchShares(tx, userId, id), readSnapshot);
  }
  openMatchParticipantAnswers(userId: string, id: string) {
    return this.db.$transaction(
      (tx) => venueOpenMatchParticipantAnswers(tx, this.places, userId, id),
      readSnapshot,
    );
  }
  async communityOpenMatches(userId: string, target: VenueOpenMatchGroupQuery) {
    await requireVenueGroupMember(this.groupMembership, userId, target);
    return this.db.$transaction(
      (tx) => listCommunityOpenMatches(tx, this.places, target, this.now()),
      readSnapshot,
    );
  }

  classCreditAvailability(userId: string, id: string, date: string) {
    return this.db.$transaction(async (tx) => {
      const source = await classCreditSource(tx, this.places, userId, id, this.now());
      const candidates = candidateVenueSlots(
        source.listing,
        source.facts,
        {
          optionId: source.details.optionId,
          date,
          units: 1,
          quantity: source.row.quantity,
        },
        this.now(),
      ).filter(({ startsAt }) => startsAt >= source.row.endsAt);
      const conflicts = await listVenueConflicts(
        tx,
        source.facts.resourceKey,
        candidates,
        this.now(),
      );
      const existing = candidates.length
        ? await tx.venueBooking.findMany({
            where: {
              creditSourceId: id,
              AND: [holdingVenueBooking(this.now())],
              startsAt: { lt: candidates.at(-1)!.endsAt },
              endsAt: { gt: candidates[0]!.startsAt },
            },
            select: { startsAt: true, endsAt: true },
          })
        : [];
      return {
        slots: candidates.map((slot) =>
          toVenueSlot(
            slot,
            !existing.some(
              (session) => session.startsAt < slot.endsAt && session.endsAt > slot.startsAt,
            ) && venueSlotAvailable(slot, source.facts, source.row.quantity, conflicts),
          ),
        ),
      };
    }, readSnapshot);
  }

  reserveClassCredit(userId: string, id: string, input: VenueCreditReserveInput) {
    return this.db.$transaction(async (tx) => {
      // Match the canonical booking lock order and return the exact same child on a retry.
      await lockVenueMember(tx, userId);
      const prior = await tx.venueBooking.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey: input.idempotencyKey } },
        include: bookingRequestsInclude(this.now()),
      });
      if (prior) {
        if (
          prior.creditSourceId !== id ||
          prior.startsAt.toISOString() !== new Date(input.startsAt).toISOString()
        )
          throw new VenueError(409, "VENUE_BOOKING_KEY_REUSED", "Request key already used");
        return { booking: bookingSummary(prior, this.now()), created: false };
      }
      const source = await classCreditSource(tx, this.places, userId, id, this.now());
      const selection = {
        optionId: source.details.optionId,
        startsAt: input.startsAt,
        quantity: source.row.quantity,
        units: 1,
        extraIds: [],
        creditSourceId: id,
      };
      const quote = await saveVenueQuote(tx, source.listing, selection, this.now(), source);
      const questions = venueGuestQuestions(source.listing, []);
      const needed = new Set([...questions.session, ...questions.equipment].map(({ id }) => id));
      const answers = Object.fromEntries(
        (source.details.guestAnswers ?? [])
          .filter(({ id }) => needed.has(id))
          .map(({ id, value }) => [id, value]),
      );
      return bookVenue(
        tx,
        this.notify,
        this.places,
        userId,
        source.row.listingId,
        {
          quoteId: quote.id,
          idempotencyKey: input.idempotencyKey,
          paymentMethod: source.row.paymentMethod,
          notes: source.details.notes,
          ...(source.details.contactPhone ? { contactPhone: source.details.contactPhone } : {}),
          guestAnswers: answers,
        },
        this.now,
      );
    }, readCommitted);
  }

  recordGymVisit(userId: string, id: string, input: VenueGymVisitInput) {
    return this.db.$transaction(
      (tx) => recordGymVisit(tx, this.places, userId, id, input, this.now()),
      readCommitted,
    );
  }

  previewBookingExtension(userId: string, id: string, input: VenueExtensionPreviewInput) {
    return this.db.$transaction(
      (tx) => previewVenueBookingExtension(tx, this.places, id, userId, input, this.now),
      readCommitted,
    );
  }

  requestBookingChange(userId: string, id: string, input: VenueBookingRequestInput) {
    return this.db.$transaction(
      (tx) => requestVenueBookingChange(tx, this.notify, this.places, id, userId, input, this.now),
      readCommitted,
    );
  }

  decideBookingChange(
    userId: string,
    id: string,
    requestId: string,
    input: VenueBookingRequestUpdate,
  ) {
    return this.db.$transaction(
      (tx) =>
        decideVenueBookingChange(
          tx,
          this.notify,
          this.places,
          id,
          requestId,
          userId,
          input,
          this.now,
        ),
      readCommitted,
    );
  }

  updateBooking(userId: string, bookingId: string, input: VenueBookingUpdate) {
    return this.db.$transaction(
      (tx) => changeVenueBooking(tx, this.notify, this.places, userId, bookingId, input, this.now),
      readCommitted,
    );
  }
}
