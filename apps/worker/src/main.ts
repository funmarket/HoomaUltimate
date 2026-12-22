import { createTournamentInvitationNotificationHandler } from "./notifications/tournament-invitation-notification.js";
import { createTeamActivityNotificationHandler } from "./notifications/team-activity-notification.js";
import { ARENA_CHALLENGE_NOTIFICATION_TOPIC } from "@hooma/contracts/notifications";
import { createArenaChallengeNotificationHandler } from "./notifications/arena-challenge-notification.js";
import { expireDueArenaChallenges } from "./arena/arena-challenge-expiry.js";
import {
  TEAM_GAME_CHECK_IN_REMINDER_TOPIC,
  TEAM_GAME_NOTIFICATION_TOPIC,
  TEAM_ACTIVITY_NOTIFICATION_TOPIC,
  TEAM_OFFER_NOTIFICATION_TOPIC,
  RIDE_LIFECYCLE_NOTIFICATION_TOPIC,
  TOURNAMENT_INVITATION_NOTIFICATION_TOPIC,
} from "@hooma/contracts/notifications";
import { createTeamGameNotificationHandler } from "./notifications/team-game-notification.js";
import { createTeamOfferNotificationHandler } from "./notifications/team-offer-notification.js";
import { createRideLifecycleNotificationHandler } from "./notifications/ride-lifecycle-notification.js";
import { WHISTLE_NOTIFICATION_REQUESTED_TOPIC } from "@hooma/contracts/whistle";
import { createWhistleNotificationHandler } from "./notifications/whistle-notification.js";
import {
  createModerationNotificationHandler,
  MODERATION_NOTIFICATION_REQUESTED_TOPIC,
} from "./notifications/moderation-notification.js";
import {
  ATHLETES_CALENDAR_MEDIA_RECONCILE_TOPIC,
  ATHLETES_IDENTITY_MEDIA_RECONCILE_TOPIC,
  ATHLETES_PHOTO_RECONCILE_TOPIC,
} from "@hooma/contracts/athletes";
import { loadObjectStorageConfig, type ObjectStorageConfig } from "@hooma/config";
import { COMMUNITY_IDENTITY_MEDIA_RECONCILE_TOPIC } from "@hooma/contracts/communities";
import { TEAM_IDENTITY_MEDIA_RECONCILE_TOPIC } from "@hooma/contracts/teams";
import { PROFILE_AVATAR_RECONCILE_TOPIC } from "@hooma/contracts/profile";
import { GEAR_UP_PRODUCT_IMAGE_RECONCILE_TOPIC } from "@hooma/contracts/gear-up";
import { PLACE_IMAGE_RECONCILE_TOPIC } from "@hooma/contracts/places";
import { REQUEST_IMAGE_RECONCILE_TOPIC } from "@hooma/contracts/requests";
import { DONATION_IMAGE_CLEANUP_TOPIC } from "@hooma/contracts/donations";
import { FUNDRAISER_COVER_RECONCILE_TOPIC } from "@hooma/contracts/fundraising";
import {
  EVENT_CANCELLED_NOTIFY_TOPIC,
  EVENT_INVITATION_NOTIFY_TOPIC,
  EVENT_RECONFIRMATION_REMINDER_TOPIC,
  EVENT_WAITLIST_PROMOTED_NOTIFY_TOPIC,
  WATCH_CULTURAL_POSTER_RECONCILE_TOPIC,
  WATCH_MATCH_LOGO_RECONCILE_TOPIC,
} from "@hooma/contracts/events";
import {
  RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
  RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC,
} from "@hooma/contracts/rides";
import { disconnectDatabase, getDatabaseClient, type PrismaClient } from "@hooma/database";
import {
  PITCH_APPLICATION_REVIEWED_TOPIC,
  PITCH_BOOKING_CANCELLED_TOPIC,
  PITCH_BOOKING_CONFIRMED_TOPIC,
  PITCH_SHARE_TARGET_NOTIFY_TOPIC,
  PITCH_BOOKING_CREATED_TOPIC,
  PITCH_BOOKING_NO_SHOW_TOPIC,
  PITCH_BOOKING_RELEASED_FOR_PLAY_TOPIC,
  PITCH_BOOKING_PAYMENT_CONFIRMED_TOPIC,
  PITCH_SLOT_RELEASED_TOPIC,
} from "@hooma/contracts/pitch";
import {
  S3ObjectStorage,
  type ObjectStorage,
  type ObjectStorageReadinessProbe,
} from "@hooma/storage";
import { createCommunityIdentityMediaCleanupHandler } from "./communities/community-identity-media-cleanup.js";
import { createTeamIdentityMediaCleanupHandler } from "./teams/team-identity-media-cleanup.js";
import { createAvatarCleanupHandler } from "./identity/avatar-cleanup.js";
import { createAthletesCalendarMediaCleanupHandler } from "./athletes/athletes-calendar-media-cleanup.js";
import { createAthletesIdentityMediaCleanupHandler } from "./athletes/athletes-identity-media-cleanup.js";
import { createAthletesPhotoCleanupHandler } from "./athletes/athletes-photo-cleanup.js";
import { cleanupExpiredEventChat } from "./events/event-chat-cleanup.js";
import { createWatchCulturalPosterCleanupHandler } from "./events/watch-cultural-poster-cleanup.js";
import { createWatchMatchLogoCleanupHandler } from "./events/watch-match-logo-cleanup.js";
import { createGearUpProductImageCleanupHandler } from "./gear-up/gear-up-product-image-cleanup.js";
import { reconcileGamerMatches } from "./gamers/match-reconciliation.js";
import { createWorkerHealthServer } from "./health/worker-health.js";
import { createPlaceImageCleanupHandler } from "./places/place-image-cleanup.js";
import { OutboxRepository } from "./outbox/outbox.repository.js";
import { createRequestImageCleanupHandler } from "./requests/request-image-cleanup.js";
import { createDonationImageCleanupHandler } from "./donations/donation-image-cleanup.js";
import { createFundraiserCoverCleanupHandler } from "./fundraising/fundraiser-cover-cleanup.js";
import { createPitchApplicationOutcomeNotificationHandler } from "./notifications/pitch-application-outcome-notification.js";
import { createPitchBookingPaymentNotificationHandler } from "./notifications/pitch-booking-payment-notification.js";
import {
  createPitchBookingCancelledNotificationHandler,
  createPitchBookingConfirmedNotificationHandler,
  createPitchBookingCreatedNotificationHandler,
  createPitchBookingNoShowNotificationHandler,
} from "./notifications/pitch-booking-lifecycle-notification.js";
import { createPitchShareTargetNotificationHandler } from "./notifications/pitch-share-target-notification.js";
import { createPitchAvailabilityWatchNotifier } from "./notifications/pitch-availability-watch-notifier.js";
import { expireRefereeBoards } from "./officiating/expire-referee-boards.js";
import { completeFinishedTeamGames } from "./teams/team-game-completion.js";
import { enqueueTeamGameCheckInReminders } from "./teams/team-game-check-in-reminder.js";
import { createTeamGameCheckInReminderHandler } from "./notifications/team-game-check-in-reminder.js";
import { enqueueEventReconfirmationReminders } from "./events/event-reconfirmation-reminder.js";
import {
  createEventCancelledNotificationHandler,
  createEventInvitationNotificationHandler,
  createEventWaitlistPromotedNotificationHandler,
} from "./notifications/event-play-notifications.js";
import { createEventReconfirmationReminderHandler } from "./notifications/event-reconfirmation-reminder-notification.js";
import { closeEndedPitchBookings } from "./pitch/pitch-booking-close.js";
import { expirePitchAvailabilityWatches } from "./pitch/pitch-availability-watch-expiry.js";
import { createPitchBookingEventCancelHandler } from "./events/pitch-booking-event-cancel.js";
import { createPitchSlotReleasedHandler } from "./pitch/pitch-slot-released.js";
import { expireDueFundraisers } from "./fundraising/fundraiser-expiry.js";
import { expireDueRequests } from "./requests/request-expiry.js";
import { type OutboxHandler, OutboxRunner } from "./outbox/outbox.runner.js";
import { cleanupOldPlayGames } from "./events/play-retention.js";
import { cleanupEndedRideListings } from "./rides/ride-retention.js";
import { createRideVehiclePhotoCleanupHandler } from "./rides/ride-vehicle-photo-cleanup.js";
import { createRideDriverProfilePhotoCleanupHandler } from "./rides/ride-driver-profile-photo-cleanup.js";
import { expireDueRides } from "./rides/ride-expiry.js";
import { cleanupExpiredWhistles } from "./whistle/whistle-cleanup.js";
import {
  PAGE_BANNER_CLEANUP_TOPIC,
  PAGE_BANNER_RECONCILE_TOPIC,
} from "@hooma/contracts/page-banner";
import {
  createPageBannerCleanupHandler,
  createPageBannerReconcileHandler,
} from "./page-banner/page-banner-cleanup.js";

// Activation is separate from deploying the additive totals migration and API readers.
const eventRetentionEnabled = process.env.HOOMA_EVENT_RETENTION_ENABLED === "true";
const EVENT_CHAT_CLEANUP_INTERVAL_MS = 60_000;
const GAMER_MATCH_RECONCILIATION_INTERVAL_MS = 15_000;
const OUTBOX_POLL_INTERVAL_MS = 5_000;
const REQUEST_EXPIRY_INTERVAL_MS = 60_000;
const RIDE_EXPIRY_INTERVAL_MS = 60_000;
const PITCH_BOOKING_CLOSURE_INTERVAL_MS = 60_000;
const WHISTLE_CLEANUP_INTERVAL_MS = 60_000;

class WorkerDatabaseReadinessProbe {
  constructor(private readonly database: PrismaClient) {}

  async check(): Promise<void> {
    await this.database.$queryRaw`SELECT 1`;
  }
}

const missingObjectStorageProbe: ObjectStorageReadinessProbe = {
  async check(): Promise<void> {
    throw new Error("Object storage is not configured");
  },
};

const objectStorageConfig = loadObjectStorageConfig(process.env);
const database = getDatabaseClient();
const outboxHandlers = new Map<string, OutboxHandler>();
outboxHandlers.set(
  RIDE_LIFECYCLE_NOTIFICATION_TOPIC,
  createRideLifecycleNotificationHandler(database),
);
outboxHandlers.set(TEAM_OFFER_NOTIFICATION_TOPIC, createTeamOfferNotificationHandler(database));
outboxHandlers.set(
  ARENA_CHALLENGE_NOTIFICATION_TOPIC,
  createArenaChallengeNotificationHandler(database),
);
outboxHandlers.set(
  TEAM_ACTIVITY_NOTIFICATION_TOPIC,
  createTeamActivityNotificationHandler(database),
);
outboxHandlers.set(
  TOURNAMENT_INVITATION_NOTIFICATION_TOPIC,
  createTournamentInvitationNotificationHandler(database),
);
outboxHandlers.set(TEAM_GAME_NOTIFICATION_TOPIC, createTeamGameNotificationHandler(database));
outboxHandlers.set(
  TEAM_GAME_CHECK_IN_REMINDER_TOPIC,
  createTeamGameCheckInReminderHandler(database),
);
outboxHandlers.set(
  WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
  createWhistleNotificationHandler(database),
);
outboxHandlers.set(
  MODERATION_NOTIFICATION_REQUESTED_TOPIC,
  createModerationNotificationHandler(database),
);
outboxHandlers.set(
  PITCH_BOOKING_PAYMENT_CONFIRMED_TOPIC,
  createPitchBookingPaymentNotificationHandler(database),
);
outboxHandlers.set(
  PITCH_BOOKING_CREATED_TOPIC,
  createPitchBookingCreatedNotificationHandler(database),
);
outboxHandlers.set(
  EVENT_RECONFIRMATION_REMINDER_TOPIC,
  createEventReconfirmationReminderHandler(database),
);
outboxHandlers.set(EVENT_CANCELLED_NOTIFY_TOPIC, createEventCancelledNotificationHandler(database));
outboxHandlers.set(
  EVENT_WAITLIST_PROMOTED_NOTIFY_TOPIC,
  createEventWaitlistPromotedNotificationHandler(database),
);
outboxHandlers.set(
  EVENT_INVITATION_NOTIFY_TOPIC,
  createEventInvitationNotificationHandler(database),
);
outboxHandlers.set(
  PITCH_SHARE_TARGET_NOTIFY_TOPIC,
  createPitchShareTargetNotificationHandler(database),
);
outboxHandlers.set(
  PITCH_APPLICATION_REVIEWED_TOPIC,
  createPitchApplicationOutcomeNotificationHandler(database),
);
outboxHandlers.set(
  PITCH_BOOKING_CONFIRMED_TOPIC,
  createPitchBookingConfirmedNotificationHandler(database),
);
outboxHandlers.set(
  PITCH_BOOKING_CANCELLED_TOPIC,
  createPitchBookingCancelledNotificationHandler(database),
);
outboxHandlers.set(
  PITCH_BOOKING_NO_SHOW_TOPIC,
  createPitchBookingNoShowNotificationHandler(database),
);
outboxHandlers.set(
  PITCH_BOOKING_RELEASED_FOR_PLAY_TOPIC,
  createPitchBookingEventCancelHandler(database),
);
outboxHandlers.set(
  PITCH_SLOT_RELEASED_TOPIC,
  createPitchSlotReleasedHandler(database, createPitchAvailabilityWatchNotifier()),
);
const storage = objectStorage(objectStorageConfig);
const storageReadiness = objectStorageReadinessProbe(storage);
if (storage) {
  const mediaStorageScope = objectStorageConfig.MEDIA_STORAGE_SCOPE;
  if (!mediaStorageScope) {
    throw new Error("MEDIA_STORAGE_SCOPE is required when object storage is configured");
  }
  outboxHandlers.set(
    ATHLETES_IDENTITY_MEDIA_RECONCILE_TOPIC,
    createAthletesIdentityMediaCleanupHandler(database, storage, mediaStorageScope),
  );
  outboxHandlers.set(
    ATHLETES_PHOTO_RECONCILE_TOPIC,
    createAthletesPhotoCleanupHandler(database, storage, mediaStorageScope),
  );
  outboxHandlers.set(
    ATHLETES_CALENDAR_MEDIA_RECONCILE_TOPIC,
    createAthletesCalendarMediaCleanupHandler(database, storage, mediaStorageScope),
  );
  outboxHandlers.set(
    RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC,
    createRideVehiclePhotoCleanupHandler(database, storage),
  );
  outboxHandlers.set(
    RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
    createRideDriverProfilePhotoCleanupHandler(database, storage, mediaStorageScope),
  );
  outboxHandlers.set(
    PLACE_IMAGE_RECONCILE_TOPIC,
    createPlaceImageCleanupHandler(database, storage, mediaStorageScope),
  );
  outboxHandlers.set(
    REQUEST_IMAGE_RECONCILE_TOPIC,
    createRequestImageCleanupHandler(database, storage, mediaStorageScope),
  );
  outboxHandlers.set(
    DONATION_IMAGE_CLEANUP_TOPIC,
    createDonationImageCleanupHandler(database, storage, mediaStorageScope),
  );
  outboxHandlers.set(
    FUNDRAISER_COVER_RECONCILE_TOPIC,
    createFundraiserCoverCleanupHandler(database, storage, mediaStorageScope),
  );
  outboxHandlers.set(
    WATCH_CULTURAL_POSTER_RECONCILE_TOPIC,
    createWatchCulturalPosterCleanupHandler(database, storage, mediaStorageScope),
  );
  outboxHandlers.set(
    WATCH_MATCH_LOGO_RECONCILE_TOPIC,
    createWatchMatchLogoCleanupHandler(database, storage, mediaStorageScope),
  );
  outboxHandlers.set(
    GEAR_UP_PRODUCT_IMAGE_RECONCILE_TOPIC,
    createGearUpProductImageCleanupHandler(database, storage, mediaStorageScope),
  );
  outboxHandlers.set(
    COMMUNITY_IDENTITY_MEDIA_RECONCILE_TOPIC,
    createCommunityIdentityMediaCleanupHandler(database, storage, mediaStorageScope),
  );
  outboxHandlers.set(
    TEAM_IDENTITY_MEDIA_RECONCILE_TOPIC,
    createTeamIdentityMediaCleanupHandler(database, storage, mediaStorageScope),
  );
  outboxHandlers.set(
    PROFILE_AVATAR_RECONCILE_TOPIC,
    createAvatarCleanupHandler(database, storage, mediaStorageScope),
  );
  outboxHandlers.set(
    PAGE_BANNER_RECONCILE_TOPIC,
    createPageBannerReconcileHandler(database, storage, mediaStorageScope),
  );
  outboxHandlers.set(
    PAGE_BANNER_CLEANUP_TOPIC,
    createPageBannerCleanupHandler(database, storage, mediaStorageScope),
  );
}
const outbox = new OutboxRunner(new OutboxRepository(database), outboxHandlers);
const healthServer = createWorkerHealthServer({
  service: "worker",
  version: process.env.npm_package_version ?? "0.1.0",
  checks: {
    postgres: new WorkerDatabaseReadinessProbe(database),
    objectStorage: storageReadiness ?? missingObjectStorageProbe,
  },
});

let cleanupRunning = false;
let gamerMatchesRunning = false;
let outboxRunning = false;
let requestExpiryRunning = false;
let arenaChallengeExpiryRunning = false;
let rideExpiryRunning = false;
let pitchBookingClosureRunning = false;
let pitchAvailabilityWatchExpiryRunning = false;
let eventReconfirmationReminderRunning = false;
let whistleCleanupRunning = false;
let shuttingDown = false;
let cleanupPromise: Promise<void> | null = null;
let gamerMatchesPromise: Promise<void> | null = null;
let outboxPromise: Promise<void> | null = null;
let requestExpiryPromise: Promise<void> | null = null;
let rideExpiryPromise: Promise<void> | null = null;
let pitchBookingClosurePromise: Promise<void> | null = null;
let pitchAvailabilityWatchExpiryPromise: Promise<void> | null = null;
let eventReconfirmationReminderPromise: Promise<void> | null = null;
let whistleCleanupPromise: Promise<void> | null = null;

async function runEventChatCleanup(): Promise<void> {
  if (cleanupRunning || shuttingDown) return;
  cleanupRunning = true;
  cleanupPromise = (async () => {
    try {
      const result = await cleanupExpiredEventChat(database);
      if (result.deletedMessages > 0 || result.deletedRooms > 0) {
        console.log("Event chat cleanup completed", result);
      }
      if (eventRetentionEnabled) {
        const removed = await cleanupOldPlayGames(database);
        if (removed) console.log("Play retention removed expired detail", { removed });
      }
    } catch (error) {
      console.error("Event cleanup failed", error);
    } finally {
      cleanupRunning = false;
      cleanupPromise = null;
    }
  })();
  await cleanupPromise;
}

async function runGamerMatchReconciliation(): Promise<void> {
  if (gamerMatchesRunning || shuttingDown) return;
  gamerMatchesRunning = true;
  gamerMatchesPromise = (async () => {
    try {
      const result = await reconcileGamerMatches(database);
      if (result.scanned > 0) console.log("Gamer match reconciliation completed", result);
    } catch (error) {
      console.error("Gamer match reconciliation batch failed", error);
    } finally {
      gamerMatchesRunning = false;
      gamerMatchesPromise = null;
    }
  })();
  await gamerMatchesPromise;
}

async function runOutbox(): Promise<void> {
  if (outboxRunning || shuttingDown || outboxHandlers.size === 0) return;
  outboxRunning = true;
  outboxPromise = (async () => {
    try {
      const result = await outbox.runOnce();
      if (result.claimed > 0) console.log("Outbox batch completed", result);
    } catch (error) {
      console.error("Outbox batch failed", error);
    } finally {
      outboxRunning = false;
      outboxPromise = null;
    }
  })();
  await outboxPromise;
}

async function runRequestExpiry(): Promise<void> {
  if (requestExpiryRunning || shuttingDown) return;
  requestExpiryRunning = true;
  requestExpiryPromise = (async () => {
    try {
      const result = await expireDueRequests(database);
      if (result.expiredRequests > 0) console.log("Request expiry completed", result);
    } catch (error) {
      console.error("Request expiry failed", error);
    } finally {
      requestExpiryRunning = false;
      requestExpiryPromise = null;
    }
  })();
  await requestExpiryPromise;
}

async function runArenaChallengeExpiry(): Promise<void> {
  if (arenaChallengeExpiryRunning || shuttingDown) return;
  arenaChallengeExpiryRunning = true;
  try {
    const result = await expireDueArenaChallenges(database);
    if (result.expiredChallenges > 0) console.log("Arena challenge expiry completed", result);
  } catch (error) {
    console.error("Arena challenge expiry failed", error);
  } finally {
    arenaChallengeExpiryRunning = false;
  }
}

async function runRideExpiry(): Promise<void> {
  if (rideExpiryRunning || shuttingDown) return;
  rideExpiryRunning = true;
  rideExpiryPromise = (async () => {
    try {
      const result = await expireDueRides(database);
      if (result.expiredOffers || result.expiredRequests)
        console.log("Ride expiry completed", result);
      if (eventRetentionEnabled) {
        const removed = await cleanupEndedRideListings(database);
        if (removed.removedOffers || removed.removedRequests || removed.queuedPhotos)
          console.log("Ride retention completed", removed);
      }
    } catch (error) {
      console.error("Ride expiry or retention failed", error);
    } finally {
      rideExpiryRunning = false;
      rideExpiryPromise = null;
    }
  })();
  await rideExpiryPromise;
}

async function runPitchBookingClosure(): Promise<void> {
  if (pitchBookingClosureRunning || shuttingDown) return;
  pitchBookingClosureRunning = true;
  pitchBookingClosurePromise = (async () => {
    try {
      const result = await closeEndedPitchBookings(database);
      if (result.completedBookings + result.unconfirmedClosedBookings > 0) {
        console.log("Pitch ended-booking closure completed", result);
      }
    } catch (error) {
      console.error("Pitch ended-booking closure failed", error);
    } finally {
      pitchBookingClosureRunning = false;
      pitchBookingClosurePromise = null;
    }
  })();
  await pitchBookingClosurePromise;
}

async function runPitchAvailabilityWatchExpiry(): Promise<void> {
  if (pitchAvailabilityWatchExpiryRunning || shuttingDown) return;
  pitchAvailabilityWatchExpiryRunning = true;
  pitchAvailabilityWatchExpiryPromise = (async () => {
    try {
      const result = await expirePitchAvailabilityWatches(database);
      if (result.expiredWatches > 0) {
        console.log("Pitch availability watch expiry completed", result);
      }
    } catch (error) {
      console.error("Pitch availability watch expiry failed", error);
    } finally {
      pitchAvailabilityWatchExpiryRunning = false;
      pitchAvailabilityWatchExpiryPromise = null;
    }
  })();
  await pitchAvailabilityWatchExpiryPromise;
}

async function runEventReconfirmationReminders(): Promise<void> {
  if (eventReconfirmationReminderRunning || shuttingDown) return;
  eventReconfirmationReminderRunning = true;
  eventReconfirmationReminderPromise = (async () => {
    try {
      const result = await enqueueEventReconfirmationReminders(database);
      if (result.enqueued > 0) console.log("Event reconfirmation reminders enqueued", result);
    } catch (error) {
      console.error("Event reconfirmation reminders failed", error);
    } finally {
      eventReconfirmationReminderRunning = false;
      eventReconfirmationReminderPromise = null;
    }
  })();
  await eventReconfirmationReminderPromise;
}

async function runTeamGameCompletion(): Promise<void> {
  if (shuttingDown) return;
  try {
    const expired = await expireRefereeBoards(database);
    if (expired > 0) console.log("Referee Cards expired", { expired });
  } catch (error) {
    console.error("Referee Card expiration failed", error);
  }
  try {
    const result = await completeFinishedTeamGames(database);
    if (result.completed > 0) console.log("Team game completion finished", result);
  } catch (error) {
    console.error("Team game completion failed", error);
  }
}

async function runTeamGameCheckInReminders(): Promise<void> {
  if (shuttingDown) return;
  try {
    const result = await enqueueTeamGameCheckInReminders(database);
    if (result.enqueued > 0) console.log("Team game check-in reminders enqueued", result);
  } catch (error) {
    console.error("Team game check-in reminders failed", error);
  }
}

async function runDonationExpiry(): Promise<void> {
  if (shuttingDown) return;
  try {
    const result = await database.donationOffer.updateMany({
      where: { status: "OPEN", expiresAt: { lte: new Date() } },
      data: { status: "EXPIRED" },
    });
    if (result.count > 0) console.log("Donation expiry completed", { expiredOffers: result.count });
  } catch (error) {
    console.error("Donation expiry failed", error);
  }
}

async function runFundraiserExpiry(): Promise<void> {
  if (shuttingDown) return;
  try {
    const result = await expireDueFundraisers(database);
    if (result > 0) console.log("Fundraiser expiry completed", { expiredFundraisers: result });
  } catch (error) {
    console.error("Fundraiser expiry failed", error);
  }
}

async function runWhistleCleanup(): Promise<void> {
  if (whistleCleanupRunning || shuttingDown) return;
  whistleCleanupRunning = true;
  whistleCleanupPromise = (async () => {
    try {
      const result = await cleanupExpiredWhistles(database);
      if (result.deletedMetadata > 0) console.log("Whistle cleanup completed", result);
    } catch (error) {
      console.error("Whistle cleanup failed", error);
    } finally {
      whistleCleanupRunning = false;
      whistleCleanupPromise = null;
    }
  })();
  await whistleCleanupPromise;
}

console.log(
  `HOOMA worker started with Event chat cleanup, Request expiry, Ride expiry, Pitch ended-booking closure and availability-watch expiry, Whistle cleanup, Gamer match reconciliation and Outbox engine (${outboxHandlers.size} handlers registered).`,
);
const healthPort = Number(process.env.PORT ?? process.env.WORKER_HEALTH_PORT ?? 3001);
healthServer.listen(healthPort, "0.0.0.0", () => {
  console.log(`HOOMA worker health server listening on ${healthPort}.`);
});
void runEventChatCleanup();
void runRequestExpiry();
void runArenaChallengeExpiry();
void runRideExpiry();
void runPitchBookingClosure();
void runPitchAvailabilityWatchExpiry();
void runEventReconfirmationReminders();
void runTeamGameCompletion();
void runTeamGameCheckInReminders();
void runDonationExpiry();
void runFundraiserExpiry();
void runWhistleCleanup();
void runGamerMatchReconciliation();
void runOutbox();
const cleanupTimer = setInterval(() => void runEventChatCleanup(), EVENT_CHAT_CLEANUP_INTERVAL_MS);
const requestExpiryTimer = setInterval(() => void runRequestExpiry(), REQUEST_EXPIRY_INTERVAL_MS);
const arenaChallengeExpiryTimer = setInterval(
  () => void runArenaChallengeExpiry(),
  REQUEST_EXPIRY_INTERVAL_MS,
);
const rideExpiryTimer = setInterval(() => void runRideExpiry(), RIDE_EXPIRY_INTERVAL_MS);
const pitchBookingClosureTimer = setInterval(
  () => void runPitchBookingClosure(),
  PITCH_BOOKING_CLOSURE_INTERVAL_MS,
);
const pitchAvailabilityWatchExpiryTimer = setInterval(
  () => void runPitchAvailabilityWatchExpiry(),
  REQUEST_EXPIRY_INTERVAL_MS,
);
const eventReconfirmationReminderTimer = setInterval(
  () => void runEventReconfirmationReminders(),
  REQUEST_EXPIRY_INTERVAL_MS,
);
const teamGameCompletionTimer = setInterval(
  () => void runTeamGameCompletion(),
  REQUEST_EXPIRY_INTERVAL_MS,
);
const teamGameCheckInReminderTimer = setInterval(
  () => void runTeamGameCheckInReminders(),
  REQUEST_EXPIRY_INTERVAL_MS,
);
const donationExpiryTimer = setInterval(() => void runDonationExpiry(), REQUEST_EXPIRY_INTERVAL_MS);
const fundraiserExpiryTimer = setInterval(
  () => void runFundraiserExpiry(),
  REQUEST_EXPIRY_INTERVAL_MS,
);
const whistleCleanupTimer = setInterval(
  () => void runWhistleCleanup(),
  WHISTLE_CLEANUP_INTERVAL_MS,
);
const gamerMatchesTimer = setInterval(
  () => void runGamerMatchReconciliation(),
  GAMER_MATCH_RECONCILIATION_INTERVAL_MS,
);
const outboxTimer = setInterval(() => void runOutbox(), OUTBOX_POLL_INTERVAL_MS);

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down worker.`);
  clearInterval(cleanupTimer);
  clearInterval(requestExpiryTimer);
  clearInterval(arenaChallengeExpiryTimer);
  clearInterval(rideExpiryTimer);
  clearInterval(pitchBookingClosureTimer);
  clearInterval(pitchAvailabilityWatchExpiryTimer);
  clearInterval(eventReconfirmationReminderTimer);
  clearInterval(teamGameCompletionTimer);
  clearInterval(teamGameCheckInReminderTimer);
  clearInterval(donationExpiryTimer);
  clearInterval(fundraiserExpiryTimer);
  clearInterval(whistleCleanupTimer);
  clearInterval(gamerMatchesTimer);
  clearInterval(outboxTimer);
  await Promise.allSettled(
    [
      cleanupPromise,
      requestExpiryPromise,
      rideExpiryPromise,
      pitchBookingClosurePromise,
      pitchAvailabilityWatchExpiryPromise,
      eventReconfirmationReminderPromise,
      whistleCleanupPromise,
      gamerMatchesPromise,
      outboxPromise,
    ].filter((promise): promise is Promise<void> => promise !== null),
  );
  await new Promise<void>((resolve, reject) => {
    healthServer.close((error) => (error ? reject(error) : resolve()));
  });
  await disconnectDatabase();
}

process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));

function objectStorage(config: ObjectStorageConfig): ObjectStorage | null {
  if (
    !config.OBJECT_STORAGE_ENDPOINT ||
    !config.OBJECT_STORAGE_REGION ||
    !config.OBJECT_STORAGE_BUCKET ||
    !config.OBJECT_STORAGE_ACCESS_KEY_ID ||
    !config.OBJECT_STORAGE_SECRET_ACCESS_KEY
  ) {
    return null;
  }
  return new S3ObjectStorage({
    endpoint: config.OBJECT_STORAGE_ENDPOINT,
    region: config.OBJECT_STORAGE_REGION,
    bucket: config.OBJECT_STORAGE_BUCKET,
    accessKeyId: config.OBJECT_STORAGE_ACCESS_KEY_ID,
    secretAccessKey: config.OBJECT_STORAGE_SECRET_ACCESS_KEY,
    urlStyle: config.OBJECT_STORAGE_URL_STYLE,
  });
}

function objectStorageReadinessProbe(
  storage: ObjectStorage | null,
): ObjectStorageReadinessProbe | undefined {
  if (storage && "check" in storage && typeof storage.check === "function") {
    return storage as ObjectStorageReadinessProbe;
  }
  return undefined;
}
