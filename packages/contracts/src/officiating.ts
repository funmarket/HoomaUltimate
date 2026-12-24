import { z } from "zod";
import { refereeUsernameSchema } from "./index.js";

// Referee Board contracts. The owning fixture (TournamentMatch) keeps identity and result authority; these
// schemas describe officiating commands and the authoritative state a viewer is allowed to read.

const id = z.string().min(1).max(64);
const revision = z.number().int().min(0);
const commandKey = z.string().trim().min(8).max(64);

/** A knockout must explicitly opt into extra time. Missing rules preserve the existing resolution flow. */
export const extraTimeRulesInputSchema = z
  .object({
    halfDurationMinutes: z.number().int().min(5).max(15).default(15),
    halfTimeMinutes: z.number().int().min(0).max(5).default(5),
    mode: z.enum(["STANDARD", "GOLDEN_GOAL"]).default("STANDARD"),
    additionalSubstitution: z.boolean().optional(),
    substitutionLimit: z.number().int().nonnegative().optional(),
    shootoutInitialKicks: z.union([z.literal(5), z.literal(3)]).default(5),
  })
  .strict();

export const extraTimeRulesSchema = extraTimeRulesInputSchema.extend({
  additionalSubstitution: z.boolean(),
});

export type ExtraTimeRules = z.infer<typeof extraTimeRulesSchema>;

export const officiatingPhaseSchema = z.enum([
  "READY",
  "FIRST_HALF",
  "HALF_TIME",
  "SECOND_HALF",
  "ET_FIRST_HALF",
  "ET_HALF_TIME",
  "ET_SECOND_HALF",
  "FULL_TIME",
]);
export const officiatingSideSchema = z.enum(["HOME", "AWAY"]);
export const officiatingEventKindSchema = z.enum(["GOAL", "FOUL", "CARD", "SUB"]);
export const officiatingCardKindSchema = z.enum(["WARNING", "YELLOW", "RED"]);
export const officiatingAssignmentStatusSchema = z.enum([
  "PENDING",
  "ACTIVE",
  "DECLINED",
  "REVOKED",
]);

/** Organizer switch before kickoff. Disabling removes any open appointment and leaves manual results untouched. */
export const officiatingActivationSchema = z
  .object({ enabled: z.boolean(), expectedRevision: revision })
  .strict();

/** The organizer officiates the game themself, or appoints an existing HOOMA user (acceptance is required). */
export const officiatingAppointmentSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("SELF"), expectedRevision: revision }).strict(),
  z
    .object({
      mode: z.literal("APPOINT"),
      officialUserId: id,
      expectedRevision: revision,
    })
    .strict(),
  z
    .object({
      mode: z.literal("DIRECTORY"),
      username: refereeUsernameSchema,
      expectedRevision: revision,
    })
    .strict(),
  z
    .object({
      mode: z.literal("USERNAME"),
      username: refereeUsernameSchema,
      expectedRevision: revision,
    })
    .strict(),
]);

/** Canonical Board identity used by both the assignment list and Referee Center. */
export const refereeFixtureContextSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("TOURNAMENT"),
    tournamentId: id,
    matchId: id,
  }),
  z.object({ type: z.literal("TEAM_GAME"), gameId: id }),
  z.object({ type: z.literal("PRIVATE"), fixtureId: id }),
  z.object({ type: z.literal("PLAY"), eventId: id }),
]);
export type RefereeFixtureContext = z.infer<typeof refereeFixtureContextSchema>;

/** Private list of the authenticated official's current assignments, without other users' records. */
export const refereeAssignmentPageSchema = z.object({
  items: z.array(
    z.object({
      id,
      context: refereeFixtureContextSchema,
      status: z.enum(["PENDING", "ACTIVE"]),
      homeName: z.string().nullable(),
      awayName: z.string().nullable(),
      scheduledAt: z.string().datetime().nullable(),
      venueLabel: z.string().nullable(),
      completed: z.boolean(),
    }),
  ),
  nextCursor: id.nullable(),
});
export type RefereeAssignmentPage = z.infer<typeof refereeAssignmentPageSchema>;

export const refereeCenterDestinations = ["desk", "calendar", "my-games", "record"] as const;
export const refereeCenterLifecycleSchema = z.enum([
  "INVITED",
  "UPCOMING",
  "LIVE",
  "AWAITING_REPORT",
  "COMPLETED",
]);
export type RefereeCenterLifecycle = z.infer<typeof refereeCenterLifecycleSchema>;

export const refereeCenterQuerySchema = z
  .object({
    destination: z.enum(refereeCenterDestinations).default("desk"),
    lifecycle: refereeCenterLifecycleSchema.optional(),
    from: z.string().datetime().optional(),
    until: z.string().datetime().optional(),
    cursor: z.string().min(1).max(512).optional(),
    limit: z.coerce.number().int().min(1).max(40).default(20),
  })
  .strict()
  .superRefine((query, issue) => {
    if (query.lifecycle && query.destination !== "my-games") {
      issue.addIssue({
        code: "custom",
        path: ["lifecycle"],
        message: "Only My Games takes a lifecycle filter",
      });
    }
    if (query.destination === "calendar") {
      const span = Date.parse(query.until ?? "") - Date.parse(query.from ?? "");
      if (!(span > 0 && span <= 32 * 86_400_000)) {
        issue.addIssue({
          code: "custom",
          path: ["until"],
          message: "Calendar needs a local month range of at most 32 days",
        });
      }
    } else if (query.from || query.until) {
      issue.addIssue({
        code: "custom",
        path: ["from"],
        message: "Only Calendar takes a date range",
      });
    }
  });
export type RefereeCenterQuery = z.output<typeof refereeCenterQuerySchema>;

const refereeCenterSideSchema = z.object({ name: z.string(), badgeUrl: z.string().nullable() });
export const refereeCenterPageSchema = z.object({
  canCreatePrivate: z.boolean(),
  items: z.array(
    z.object({
      id,
      context: refereeFixtureContextSchema,
      lifecycle: refereeCenterLifecycleSchema,
      title: z.string().nullable(),
      home: refereeCenterSideSchema.nullable(),
      away: refereeCenterSideSchema.nullable(),
      scheduledAt: z.string().datetime().nullable(),
      venueLabel: z.string().nullable(),
      confirmedAt: z.string().datetime().nullable(),
    }),
  ),
  nextCursor: z.string().nullable(),
  record: z
    .object({
      competitionReports: z.number().int().nonnegative(),
      privateReports: z.number().int().nonnegative(),
    })
    .nullable(),
});
export type RefereeCenterPageData = z.infer<typeof refereeCenterPageSchema>;

export const officiatingResponseSchema = z
  .object({
    decision: z.enum(["ACCEPT", "DECLINE"]),
    expectedRevision: revision,
  })
  .strict();

export const refereeInviteTokenSchema = z.object({ token: z.string().min(1).max(200) }).strict();
/** What anyone holding an invite link may learn before signing in. */
export type RefereeInvitePreview =
  | { readonly status: "OPEN" | "CLAIMED"; readonly handle: string }
  | { readonly status: "UNAVAILABLE" };
/** The organizer's open invite; null when there is nothing to share. */
export interface RefereeInviteStatus {
  readonly invite: { readonly handle: string } | null;
}

export const officiatingRevokeSchema = z.object({ expectedRevision: revision }).strict();
export const officiatingReportSubmitSchema = z.object({ expectedRevision: revision }).strict();

const factsDigest = z.string().regex(/^[0-9a-f]{64}$/);
/** The organizer reviews the report by its facts digest; a changed report is refused as stale. */
export const officiatingReportReturnSchema = z
  .object({
    factsDigest,
    expectedReportRevision: revision.optional(),
    reason: z.string().trim().min(3).max(300),
  })
  .strict();
export const officiatingReportConfirmSchema = z
  .object({ factsDigest, expectedReportRevision: revision.optional() })
  .strict();

export const officiatingReportStatusSchema = z.enum([
  "SUBMITTED",
  "RETURNED",
  "CONFIRMING",
  "CONFIRMED",
]);

/** One step of the report workflow, in order. Shown to the people running the board only. */
export const officiatingReportActionSchema = z.object({
  action: z.enum([
    "SUBMITTED",
    "ADVANCEMENT_RESOLVED",
    "RETURNED",
    "RESUBMITTED",
    "CONFIRMING",
    "CONFIRMED",
  ]),
  actorName: z.string().nullable(),
  reason: z.string().nullable(),
  boardRevision: z.number().int().min(1),
  createdAt: z.string().datetime(),
});

/** The official report as stored. Shown to the people running the board only. */
export const officiatingReportSchema = z.object({
  id: id.optional(),
  submittedAt: z.string().datetime(),
  submittedByName: z.string().nullable(),
  boardRevision: z.number().int().min(1),
  homeScore: z.number().int().min(0),
  awayScore: z.number().int().min(0),
  firstHalfStoppageSeconds: z.number().int().min(0),
  secondHalfStoppageSeconds: z.number().int().min(0),
  eventCount: z.number().int().min(0),
  factsDigest,
  advancement: z
    .object({
      winnerSide: officiatingSideSchema,
      method: z.enum([
        "ADVANCEMENT_BETTER_STATS",
        "ADVANCEMENT_COIN_TOSS",
        "ADVANCEMENT_REFEREE_DECISION",
      ]),
      evidence: z.record(z.string(), z.union([z.number(), z.string()])),
    })
    .nullable()
    .optional(),
  shootout: z.object({ home: z.number(), away: z.number() }).nullable().optional(),
  status: officiatingReportStatusSchema,
  returnReason: z.string().nullable(),
  confirmedByName: z.string().nullable(),
  confirmedAt: z.string().datetime().nullable(),
  history: z.array(officiatingReportActionSchema),
});

export const refereeWinnerReasonSchema = z.enum([
  "FORFEIT_WALKOVER",
  "INSUFFICIENT_PLAYERS",
  "DISCIPLINARY_ABANDONMENT",
  "OFFICIAL_COIN_TOSS",
]);
export type RefereeWinnerReason = z.infer<typeof refereeWinnerReasonSchema>;

const kickOutcome = z.enum(["SCORED", "SAVED", "MISSED"]);
export const shootoutActionSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("KICK"),
      side: officiatingSideSchema,
      playerId: id,
      outcome: kickOutcome,
    })
    .strict(),
  z
    .object({
      kind: z.literal("CORRECT_KICK"),
      correctsId: id,
      outcome: z.union([kickOutcome, z.literal("VOID")]),
      voidFollowingIds: z.array(commandKey).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("EXCLUDE"),
      side: officiatingSideSchema,
      playerId: id,
    })
    .strict(),
  z
    .object({
      kind: z.literal("CARD"),
      side: officiatingSideSchema,
      playerId: id,
      card: z.enum(["YELLOW", "RED"]),
    })
    .strict(),
  z
    .object({
      kind: z.literal("KEEPER"),
      side: officiatingSideSchema,
      playerId: id,
    })
    .strict(),
  z
    .object({
      kind: z.literal("REPLACE_KEEPER"),
      side: officiatingSideSchema,
      playerId: id,
    })
    .strict(),
]);

export const shootoutLedgerSchema = z.object({
  firstSide: officiatingSideSchema,
  start: z.object({
    id: commandKey,
    actorUserId: id,
    at: z.string().datetime(),
    revision,
  }),
  initialKicks: z.union([z.literal(3), z.literal(5)]),
  players: z.object({ HOME: z.array(id), AWAY: z.array(id) }),
  namedSubstitutes: z.object({ HOME: z.array(id), AWAY: z.array(id) }).optional(),
  substitutionRemaining: z
    .object({
      HOME: z.number().int().nonnegative(),
      AWAY: z.number().int().nonnegative(),
    })
    .optional(),
  records: z.array(
    z.object({
      id: commandKey,
      actorUserId: id,
      at: z.string().datetime(),
      revision,
      action: shootoutActionSchema,
    }),
  ),
});
export type ShootoutLedger = z.infer<typeof shootoutLedgerSchema>;

export const officiatingKitColourSchema = z.enum([
  "WHITE",
  "BLACK",
  "GREY",
  "RED",
  "ORANGE",
  "YELLOW",
  "GREEN",
  "BLUE",
  "NAVY",
  "PURPLE",
  "PINK",
  "BROWN",
]);
export type OfficiatingKitColour = z.infer<typeof officiatingKitColourSchema>;
const officiatingKitColoursSchema = z
  .object({
    HOME: officiatingKitColourSchema.nullable(),
    AWAY: officiatingKitColourSchema.nullable(),
  })
  .strict();

export const officiatingRuleTemplateSchema = z.enum(["STANDARD", "SHORT", "TRAINING"]);
export const officiatingPreparationInputSchema = z
  .object({
    key: commandKey,
    template: officiatingRuleTemplateSchema,
    /** Null keeps the toss unset; the sheet is saved and shown as it is. */
    winner: officiatingSideSchema.nullable(),
    choice: z.enum(["KICKOFF", "END"]).nullable(),
    winnerAttacks: z.enum(["LEFT", "RIGHT"]).nullable(),
    /** Omit to preserve existing colours; send null for a side to clear it. */
    kitColours: officiatingKitColoursSchema.optional(),
  })
  .strict();
export type OfficiatingPreparationInput = z.infer<typeof officiatingPreparationInputSchema>;
export const regulationRulesSchema = z.object({
  template: officiatingRuleTemplateSchema,
  clockMode: z.literal("CONTINUOUS"),
  halfTimeMinutes: z.number().int().min(0).max(15),
  resolution: z.enum(["DRAW_ALLOWED", "KNOCKOUT", "NO_OFFICIAL_RESULT"]),
});
export const officiatingPreparationRecordSchema = z.object({
  template: officiatingRuleTemplateSchema,
  winner: officiatingSideSchema.nullable(),
  choice: z.enum(["KICKOFF", "END"]).nullable(),
  winnerAttacks: z.enum(["LEFT", "RIGHT"]).nullable(),
  kitColours: officiatingKitColoursSchema.optional(),
  revision,
  recordedAt: z.string().datetime(),
  receipts: z.array(z.object({ key: commandKey, digest: z.string().length(64) })).max(64),
});
export type OfficiatingPreparationRecord = z.infer<typeof officiatingPreparationRecordSchema>;

const attackingEnd = z.enum(["LEFT", "RIGHT"]);
const directions = z.object({ HOME: attackingEnd, AWAY: attackingEnd });
const matchTossSchema = z.object({
  winner: officiatingSideSchema,
  choice: z.enum(["KICKOFF", "END"]),
  winnerAttacks: attackingEnd,
  firstHalf: directions,
  secondHalf: directions,
  firstKickoff: officiatingSideSchema,
  secondKickoff: officiatingSideSchema,
});
const prepSheet = z.array(
  z.object({ name: z.string().nullable(), role: z.enum(["STARTER", "BENCH"]) }),
);
// Display-only: why Kick off is unavailable. Never a gate; the server decides availability.
export const kickoffBlockReasonSchema = z.enum([
  "CONTEXT_NOT_READY",
  "ENTRIES_MISSING",
  "ROSTER_NOT_READY",
  "CONFIRMATION_DISABLED",
]);
export type KickoffBlockReason = z.infer<typeof kickoffBlockReasonSchema>;
export const officiatingPreparationSchema = z.object({
  officialAccepted: z.boolean(),
  rosterReady: z.boolean(),
  kickoffAvailable: z.boolean(),
  kickoffBlockedBy: kickoffBlockReasonSchema.nullish(),
  templates: z.array(regulationRulesSchema.extend({ periodSeconds: z.number().int().positive() })),
  toss: matchTossSchema.nullable(),
  selectedTemplate: officiatingRuleTemplateSchema,
  savedRevision: revision.nullable(),
  kitColours: officiatingKitColoursSchema.optional(),
  extraTime: extraTimeRulesSchema.optional(),
  roster: z.object({ HOME: prepSheet, AWAY: prepSheet }),
});
export type OfficiatingPreparation = z.infer<typeof officiatingPreparationSchema>;

/** Preparation, period, final whistle and official report sealing commands. */
export const officiatingPeriodSchema = z
  .object({
    command: z.enum([
      "SAVE_PREPARATION",
      "KICKOFF",
      "END_FIRST_PERIOD",
      "START_SECOND_HALF",
      "START_EXTRA_TIME",
      "SHOOTOUT",
      "PAUSE",
      "RESUME",
      "FULL_TIME",
      "SEAL_REPORT",
      "ANNOUNCE_WINNER",
    ]),
    expectedRevision: revision,
    reportId: id.optional(),
    preparation: officiatingPreparationInputSchema.optional(),
    shootoutCommand: z
      .object({
        key: commandKey,
        action: z.union([
          z
            .object({
              kind: z.literal("START"),
              firstSide: officiatingSideSchema,
            })
            .strict(),
          shootoutActionSchema,
        ]),
      })
      .strict()
      .optional(),
    announcement: z
      .object({
        winnerSide: officiatingSideSchema,
        reason: refereeWinnerReasonSchema,
        note: z.string().trim().min(1).max(500).optional(),
      })
      .strict()
      .optional(),
    shootout: z
      .object({
        home: z.number().int().min(0).max(99),
        away: z.number().int().min(0).max(99),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((input) => (input.command === "SAVE_PREPARATION") === Boolean(input.preparation), {
    path: ["preparation"],
    message: "Provide a supported template and the actual toss result",
  })
  .refine((input) => (input.command === "SHOOTOUT") === Boolean(input.shootoutCommand), {
    path: ["shootoutCommand"],
    message: "Provide an individual shootout command",
  })
  .refine((input) => (input.command === "ANNOUNCE_WINNER") === Boolean(input.announcement), {
    path: ["announcement"],
    message: "A winner announcement requires a side and a structured reason",
  })
  .refine(
    (input) =>
      !input.shootout ||
      ((input.command === "FULL_TIME" || input.command === "SEAL_REPORT") &&
        input.shootout.home !== input.shootout.away),
    {
      path: ["shootout"],
      message: "Only the final whistle or report seal takes a shootout, with distinct scores",
    },
  );

export const officiatingStoppageReasonSchema = z.enum([
  "INJURY",
  "SUBSTITUTION",
  "DISCIPLINE",
  "TIME_WASTING",
  "OTHER",
]);
export type OfficiatingStoppageReason = z.infer<typeof officiatingStoppageReasonSchema>;

const stoppageId = z.string().uuid();
export const officiatingStoppageSchema = z.discriminatedUnion("command", [
  z
    .object({
      command: z.literal("START"),
      expectedRevision: revision,
      /** Optional metadata; starting the clock never waits for a reason. */
      reason: officiatingStoppageReasonSchema.optional(),
      commandKey: commandKey.optional(),
    })
    .strict(),
  z
    .object({
      command: z.literal("END"),
      expectedRevision: revision,
      /** Optional only for compatibility with older clients; revision still binds the active interval. */
      stoppageId: stoppageId.optional(),
      commandKey: commandKey.optional(),
    })
    .strict(),
  z
    .object({
      command: z.literal("SET_REASON"),
      expectedRevision: revision,
      stoppageId,
      reason: officiatingStoppageReasonSchema,
      commandKey,
    })
    .strict(),
]);

/** The official's announced minimum added time for the current half, in whole minutes. */
export const officiatingAddedTimeSchema = z
  .object({
    minutes: z.number().int().min(0).max(30),
    expectedRevision: revision,
  })
  .strict();

const eventBase = {
  commandKey,
  expectedRevision: revision,
};

export const officiatingEventSchema = z.discriminatedUnion("kind", [
  z
    .object({
      ...eventBase,
      kind: z.literal("GOAL"),
      side: officiatingSideSchema,
      /** Null when the scorer is unknown; attribution is never invented. */
      playerUserId: id.nullable(),
      ownGoal: z.boolean().optional(),
      assistUserId: id.nullable().optional(),
      correctsEventId: id.optional(),
      voidGoal: z.literal(true).optional(),
    })
    .strict(),
  z
    .object({
      ...eventBase,
      kind: z.literal("FOUL"),
      side: officiatingSideSchema,
      playerUserId: id.nullable(),
    })
    .strict(),
  z
    .object({
      ...eventBase,
      kind: z.literal("CARD"),
      side: officiatingSideSchema,
      cardKind: officiatingCardKindSchema,
      playerUserId: id.nullable(),
      /** The FOUL event this card belongs to, so one foul counts once. */
      foulEventId: id.nullable(),
    })
    .strict(),
  z
    .object({
      ...eventBase,
      kind: z.literal("SUB"),
      side: officiatingSideSchema,
      playerUserId: id,
      incomingUserId: id,
    })
    .strict()
    .refine((value) => value.playerUserId !== value.incomingUserId, {
      message: "The outgoing and incoming player must differ",
      path: ["incomingUserId"],
    }),
]);

const deviceEpoch = z.string().uuid();
const deviceToken = z.string().regex(/^[a-f0-9]{64}$/);
const deviceSequence = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const deviceDigest = z.string().regex(/^[a-f0-9]{64}$/);

export const officiatingDevicePrepareSchema = z
  .object({
    deviceId: z.string().uuid(),
    clientClockAnchor: z.string().datetime(),
    recoveryPublicKey: z.string().regex(/^[A-Za-z0-9_-]{300,1200}$/),
  })
  .strict();
export const officiatingDeviceReplaySchema = z
  .object({
    epoch: deviceEpoch,
    token: deviceToken,
    sequence: deviceSequence,
    idempotencyKey: commandKey,
    payloadDigest: deviceDigest,
    // A legacy digest lookup must never apply a new command.
    receiptOnly: z.literal(true).optional(),
    recordedAt: z.string().datetime(),
    command: z.discriminatedUnion("kind", [
      z
        .object({
          kind: z.literal("PERIOD"),
          payload: officiatingPeriodSchema.refine(
            (value) =>
              value.command !== "SAVE_PREPARATION" &&
              value.command !== "ANNOUNCE_WINNER" &&
              value.command !== "SEAL_REPORT",
            "Preparation and official report actions are sent directly online",
          ),
        })
        .strict(),
      z
        .object({
          kind: z.literal("STOPPAGE"),
          payload: officiatingStoppageSchema,
        })
        .strict(),
      z
        .object({
          kind: z.literal("ADDED_TIME"),
          payload: officiatingAddedTimeSchema,
        })
        .strict(),
      z.object({ kind: z.literal("EVENT"), payload: officiatingEventSchema }).strict(),
    ]),
  })
  .strict();
export const officiatingDeviceAckSchema = z
  .object({
    epoch: deviceEpoch,
    token: deviceToken,
    acknowledgedSequence: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    outboxRemainingCount: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  })
  .strict();
export const officiatingDeviceCloseSchema = z
  .object({
    epoch: deviceEpoch,
    token: deviceToken,
    lastSequence: z.number().int().min(0),
  })
  .strict();
export const officiatingDeviceOverrideSchema = z
  .object({ reason: z.string().trim().min(3).max(300) })
  .strict();

export const officiatingDeviceSessionSchema = z.object({
  epoch: deviceEpoch,
  credentialCiphertext: z.string().regex(/^[A-Za-z0-9_-]{300,1200}$/),
  serverClockAnchor: z.string().datetime(),
  serverSampledAt: z.string().datetime().optional(),
  acknowledgedSequence: z.number().int().min(0),
});
export const officiatingDeviceCommandReceiptSchema = z.object({
  epoch: deviceEpoch,
  sequence: deviceSequence,
  idempotencyKey: commandKey,
  payloadDigest: deviceDigest,
  boardRevision: revision,
});

export const officiatingDeviceReceiptSchema = z.object({
  epoch: deviceEpoch,
  acceptedSequence: z.number().int().min(0),
  acknowledgedSequence: z.number().int().min(0),
  boardRevision: revision,
  syncState: z.enum(["DIRTY_UNCONFIRMED", "SYNCED", "CLOSED", "OVERRIDDEN"]),
  closureReceipt: z
    .object({
      epoch: deviceEpoch,
      lastSequence: z.number().int().min(0),
      boardRevision: revision,
    })
    .nullable(),
});

export const officiatingTimelineEventSchema = z.object({
  ownGoal: z.boolean().optional(),
  assistName: z.string().nullable().optional(),
  corrected: z.boolean().optional(),
  secondCaution: z.boolean().optional(),
  id: z.string(),
  kind: officiatingEventKindSchema,
  side: officiatingSideSchema.nullable(),
  cardKind: officiatingCardKindSchema.nullable(),
  periodNumber: z.number().int().min(1).max(4),
  clockSeconds: z.number().int().min(0),
  revision: z.number().int().min(1),
  playerName: z.string().nullable(),
  incomingName: z.string().nullable(),
  /** Canonical identities and the command key are shown to privileged viewers only (null otherwise). */
  playerUserId: z.string().nullable(),
  incomingUserId: z.string().nullable(),
  externalPlayerId: z.string().nullable().optional(),
  externalIncomingId: z.string().nullable().optional(),
  externalAssistId: z.string().nullable().optional(),
  commandKey: z.string().nullable(),
  foulEventId: z.string().nullable(),
  recordedAt: z.string().datetime(),
});

export const officiatingViewerRoleSchema = z.enum([
  "ORGANIZER",
  "OFFICIAL",
  "PENDING_OFFICIAL",
  "VIEWER",
]);

export const officiatingLineupPlayerSchema = z.object({
  // Legacy Board selector: a User ID in registered contexts, a fixture-local ID in PRIVATE.
  userId: z.string(),
  externalPlayerId: z.string().optional(),
  name: z.string().nullable(),
  role: z.enum(["STARTER", "BENCH"]),
  onField: z.boolean(),
  dismissed: z.boolean().optional(),
});

export const officiatingSideLineupSchema = z.object({
  frozen: z.boolean(),
  players: z.array(officiatingLineupPlayerSchema),
});

export const matchRefereeCandidateSchema = z
  .object({
    username: z.string(),
    displayName: z.string(),
    roles: z.array(z.enum(["COACH", "MANAGER", "PLAYER", "ORGANIZER"])),
  })
  .strict();
export type MatchRefereeCandidate = z.infer<typeof matchRefereeCandidateSchema>;

export const officiatingStateSchema = z.object({
  appointmentCandidates: z.array(matchRefereeCandidateSchema).optional(),
  tournamentId: z.string().nullable(),
  tournamentMatchId: z.string().nullable(),
  tournamentStatus: z
    .enum(["REGISTRATION_OPEN", "IN_PROGRESS", "COMPLETED", "CANCELLED"])
    .nullable(),
  teamGameId: z.string().optional(),
  privateFixtureId: z.string().optional(),
  playEventId: z.string().optional(),
  competition: z.enum(["KNOCKOUT", "LEAGUE"]).optional(),
  abandoned: z.boolean().optional(),
  fixture: z.object({
    home: z.object({
      name: z.string().nullable(),
      entryId: z.string().nullable(),
      badgeUrl: z.string().nullable(),
    }),
    away: z.object({
      name: z.string().nullable(),
      entryId: z.string().nullable(),
      badgeUrl: z.string().nullable(),
    }),
    scheduledAt: z.string().datetime().nullable(),
    venueLabel: z.string().nullable(),
    completed: z.boolean(),
  }),
  enabled: z.boolean(),
  phase: officiatingPhaseSchema,
  periodNumber: z.number().int().min(1).max(4),
  /** The server anchor. The client interpolates the displayed clock from these values, not from a timer. */
  clockSeconds: z.number().int().min(0),
  clockRunning: z.boolean(),
  clockAnchorAt: z.string().datetime().nullable(),
  kickedOffAt: z.string().datetime().nullable(),
  timedOutAt: z.string().datetime().nullable().optional(),
  reviewDeadlineAt: z.string().datetime().nullable().optional(),
  knockoutDecisionDeadlineAt: z.string().datetime().nullable().optional(),
  lastShootoutActivityAt: z.string().datetime().nullable().optional(),
  shootoutInterruptedAt: z.string().datetime().nullable().optional(),
  deviceEvidencePending: z.boolean().optional(),
  // Only the replay response includes this committed per-command receipt.
  deviceCommandReceipt: officiatingDeviceCommandReceiptSchema.optional(),
  pausedAt: z.string().datetime().nullable().optional(),
  /** The rule set frozen at kickoff; null before kickoff. Only the supported revision is ever returned. */
  penaltySeries: z
    .object({
      initialKicks: z.union([z.literal(3), z.literal(5)]),
      goals: z.object({ HOME: z.number().int(), AWAY: z.number().int() }),
      counts: z.object({ HOME: z.number().int(), AWAY: z.number().int() }),
      nextSide: officiatingSideSchema.nullable(),
      eligible: z.object({ HOME: z.array(id), AWAY: z.array(id) }),
      nextKickers: z.array(id),
      lastKickId: commandKey.nullable(),
      kicks: z.array(
        z.object({
          id: commandKey,
          side: officiatingSideSchema,
          playerId: id,
          outcome: kickOutcome,
          attempt: z.number().int(),
        }),
      ),
      keepers: z.object({ HOME: id.nullable(), AWAY: id.nullable() }),
      replacements: z.object({ HOME: z.array(id), AWAY: z.array(id) }),
      winningSide: officiatingSideSchema.nullable(),
    })
    .optional(),
  preparation: officiatingPreparationSchema.optional(),
  matchToss: matchTossSchema.optional(),
  matchKitColours: officiatingKitColoursSchema.optional(),
  halfTimeEndsAt: z.string().datetime().nullable().optional(),
  intervalRemainingSeconds: z.number().int().nonnegative().optional(),
  /** Actual playing time within the current period. Missing for legacy periods with no known offset. */
  periodElapsedSeconds: z.number().int().nonnegative().optional(),
  rules: z
    .object({
      regulation: regulationRulesSchema.optional(),
      revision: z.number().int(),
      periodSeconds: z.number().int(),
      extraTime: extraTimeRulesSchema.optional(),
    })
    .nullable(),
  /** The running stoppage stopwatch, or null. It never pauses the match clock. */
  stoppage: z
    .object({
      id: stoppageId,
      reason: officiatingStoppageReasonSchema.nullable(),
      periodNumber: z.number().int().min(1).max(4),
      startedAt: z.string().datetime(),
      elapsedSeconds: z.number().int().min(0),
    })
    .nullable(),
  /** Authorized Board history of canonical stoppage intervals. */
  stoppageHistory: z
    .array(
      z.object({
        id: stoppageId,
        reason: officiatingStoppageReasonSchema.nullable(),
        periodNumber: z.number().int().min(1).max(4),
        startedAt: z.string().datetime(),
        endedAt: z.string().datetime().nullable(),
        elapsedSeconds: z.number().int().min(0).nullable(),
      }),
    )
    .optional(),
  /** Closed stoppage time per half. The running stoppage is not included until it ends. */
  stoppageTotals: z.object({
    extraTimeFirstHalfSeconds: z.number().int().min(0).optional(),
    extraTimeSecondHalfSeconds: z.number().int().min(0).optional(),
    firstHalfSeconds: z.number().int().min(0),
    secondHalfSeconds: z.number().int().min(0),
  }),
  announcedAddedMinutes: z.number().int().min(0),
  /** Retained period minimums; unknown legacy history is null, not zero. */
  announcedAddedMinutesByPeriod: z
    .object({
      firstHalf: z.number().int().min(0).nullable(),
      secondHalf: z.number().int().min(0).nullable(),
      extraTimeFirstHalf: z.number().int().min(0).nullable(),
      extraTimeSecondHalf: z.number().int().min(0).nullable(),
    })
    .optional(),
  score: z.object({
    home: z.number().int().min(0),
    away: z.number().int().min(0),
  }),
  /** Frozen lineup per side, with each player's role and current field state. Empty until Tournament freezes it. */
  lineup: z.object({
    home: officiatingSideLineupSchema,
    away: officiatingSideLineupSchema,
  }),
  revision: revision,
  assignment: z
    .object({
      id: z.string(),
      status: officiatingAssignmentStatusSchema,
      officialUserId: z.string(),
      officialName: z.string().nullable(),
    })
    .nullable(),
  viewer: z.object({
    role: officiatingViewerRoleSchema,
    canControl: z.boolean(),
    /** Tournament kickoff readiness from the same frozen starting lineups used by the command. */
    canKickoff: z.boolean().optional(),
    canCorrectReview: z.boolean().optional(),
    canRecordExtraTimeShootout: z.boolean().optional(),
    canStartShootout: z.boolean().optional(),
    canEditShootout: z.boolean().optional(),
    canStartExtraTime: z.boolean().optional(),
    canVoidGoldenGoal: id.optional(),
    canAnnounceWinner: z.boolean().optional(),
    canSealReport: z.boolean().optional(),
    canManage: z.boolean(),
    /** True only when the server has report confirmation enabled and this viewer organizes the fixture. */
    canReviewReport: z.boolean(),
    canActivate: z.boolean(),
  }),
  report: officiatingReportSchema.nullable(),
  timeline: z.array(officiatingTimelineEventSchema),
});

export type OfficiatingPhase = z.infer<typeof officiatingPhaseSchema>;
export type OfficiatingActivation = z.infer<typeof officiatingActivationSchema>;
export type OfficiatingAppointment = z.infer<typeof officiatingAppointmentSchema>;
export type OfficiatingResponse = z.infer<typeof officiatingResponseSchema>;
export type OfficiatingRevoke = z.infer<typeof officiatingRevokeSchema>;
export type OfficiatingReportSubmit = z.infer<typeof officiatingReportSubmitSchema>;
export type OfficiatingPeriod = z.infer<typeof officiatingPeriodSchema>;
export type OfficiatingStoppage = z.infer<typeof officiatingStoppageSchema>;
export type OfficiatingAddedTime = z.infer<typeof officiatingAddedTimeSchema>;
export type OfficiatingEvent = z.infer<typeof officiatingEventSchema>;
export type OfficiatingDevicePrepare = z.infer<typeof officiatingDevicePrepareSchema>;
export type OfficiatingDeviceReplay = z.infer<typeof officiatingDeviceReplaySchema>;
export type OfficiatingDeviceAck = z.infer<typeof officiatingDeviceAckSchema>;
export type OfficiatingDeviceClose = z.infer<typeof officiatingDeviceCloseSchema>;
export type OfficiatingDeviceOverride = z.infer<typeof officiatingDeviceOverrideSchema>;
export type OfficiatingDeviceSession = z.infer<typeof officiatingDeviceSessionSchema>;
export type OfficiatingDeviceReceipt = z.infer<typeof officiatingDeviceReceiptSchema>;
export type OfficiatingSideLineup = z.infer<typeof officiatingSideLineupSchema>;
export type OfficiatingState = z.infer<typeof officiatingStateSchema>;
export type OfficiatingTimelineEvent = z.infer<typeof officiatingTimelineEventSchema>;
export type OfficiatingReportReturn = z.infer<typeof officiatingReportReturnSchema>;
export type OfficiatingReportConfirm = z.infer<typeof officiatingReportConfirmSchema>;

const teamGameCommand = { expectedRevision: revision };
const officiatingReason = z.string().trim().min(3).max(300);

export const teamGameOfficiatingSetupSchema = z.discriminatedUnion("command", [
  z
    .object({
      ...teamGameCommand,
      command: z.literal("PROPOSE"),
      refereeUsername: refereeUsernameSchema.optional(),
      refereeUserId: id.optional(),
      reviewerUserId: id.optional(),
      reviewerUsername: refereeUsernameSchema.optional(),
    })
    .strict()
    .refine((input) => Boolean(input.refereeUsername) !== Boolean(input.refereeUserId), {
      message: "Choose exactly one referee selection",
      path: ["refereeUsername"],
    })
    .refine((input) => Boolean(input.reviewerUsername) !== Boolean(input.reviewerUserId), {
      message: "Choose exactly one reviewer selection",
      path: ["reviewerUsername"],
    }),
  z.object({ ...teamGameCommand, command: z.literal("APPROVE") }).strict(),
  z.object({ ...teamGameCommand, command: z.literal("WITHDRAW") }).strict(),
  z.object({ ...teamGameCommand, command: z.literal("READY") }).strict(),
  z
    .object({
      ...teamGameCommand,
      command: z.literal("PROPOSE_REVIEWER"),
      reviewerUserId: id.optional(),
      reviewerUsername: refereeUsernameSchema.optional(),
    })
    .strict()
    .refine((input) => Boolean(input.reviewerUsername) !== Boolean(input.reviewerUserId), {
      message: "Choose exactly one reviewer selection",
      path: ["reviewerUsername"],
    }),
  z.object({ ...teamGameCommand, command: z.literal("APPROVE_REVIEWER") }).strict(),
  z
    .object({
      ...teamGameCommand,
      command: z.literal("REQUEST_ABANDON"),
      reason: officiatingReason,
    })
    .strict(),
  z
    .object({
      ...teamGameCommand,
      command: z.literal("CLOSE_ABANDON"),
      reason: officiatingReason,
    })
    .strict(),
]);

export type TeamGameOfficiatingSetup = z.infer<typeof teamGameOfficiatingSetupSchema>;
export interface TeamGameOfficiatingSetupState {
  readonly appointmentCandidates?: MatchRefereeCandidate[];
  readonly revision: number;
  readonly status: "SETUP" | "LIVE" | "ABANDONED" | "CLOSED";
  readonly coachSide: "HOME" | "AWAY" | null;
  readonly refereeUserId: string | null;
  readonly reviewerUserId: string | null;
  readonly refereeName?: string | null;
  readonly reviewerName?: string | null;
  readonly agreed: { HOME: boolean; AWAY: boolean };
  readonly ready: { HOME: boolean; AWAY: boolean };
  readonly replacement: {
    reviewerUserId: string;
    reviewerName?: string | null;
    side: "HOME" | "AWAY";
  } | null;
  readonly abandonment: {
    requestReason: string;
    closeReason: string | null;
  } | null;
  readonly canRequestAbandon: boolean;
  readonly canCloseAbandoned: boolean;
  readonly canReplaceReviewer: boolean;
  readonly canStartSetup: boolean;
  readonly canReady: boolean;
  /** Team-owned read-side readiness; the Board must still revalidate under lock. */
  readonly canKickoff?: boolean;
}

export const playerMatchRecordsSchema = z.object({
  hoomaScore: z.number().int().min(0).max(100).optional(),
  provisionalPlay: z.literal(true).optional(),
  scoreHasOutcomes: z.boolean().optional(),
  trackedMatches: z.number().int().nonnegative(),
  liveMatches: z.number().int().nonnegative(),
  playedMatches: z.number().int().nonnegative(),
  goals: z.number().int().nonnegative(),
  assists: z.number().int().nonnegative(),
  fouls: z.number().int().nonnegative(),
  yellowCards: z.number().int().nonnegative(),
  redCards: z.number().int().nonnegative(),
  playingSeconds: z.number().int().nonnegative().nullable(),
});

export type PlayerMatchRecords = z.infer<typeof playerMatchRecordsSchema>;

export const teamMatchRecordsSchema = playerMatchRecordsSchema
  .omit({
    trackedMatches: true,
    playingSeconds: true,
    provisionalPlay: true,
    hoomaScore: true,
    scoreHasOutcomes: true,
  })
  .extend({
    wins: z.number().int().nonnegative(),
    draws: z.number().int().nonnegative(),
    losses: z.number().int().nonnegative(),
    cleanSheets: z.number().int().nonnegative(),
  });

export type TeamMatchRecords = z.infer<typeof teamMatchRecordsSchema>;

export const refereeHireEligibleFixturesSchema = z.object({
  items: z.array(
    z.object({
      title: z.string(),
      scheduledAt: z.string().datetime().nullable(),
      context: refereeFixtureContextSchema,
    }),
  ),
});

export const refereeHireCreateSchema = z
  .object({
    username: refereeUsernameSchema,
    commandKey: z.string().uuid(),
    note: z.string().trim().min(1).max(240).optional(),
  })
  .strict();

export const refereeHireDecisionSchema = z
  .object({ decision: z.enum(["ACCEPT", "DECLINE", "WITHDRAW"]) })
  .strict();

export const refereeHireRequestSchema = z.object({
  id,
  status: z.enum(["PENDING", "ACCEPTED", "DECLINED", "WITHDRAWN"]),
  direction: z.enum(["SENT", "RECEIVED"]),
  other: z.object({ username: refereeUsernameSchema, displayName: z.string() }),
  note: z.string().nullable(),
  createdAt: z.string().datetime(),
  canCreateFixture: z.boolean(),
  matchCreated: z.boolean(),
  fixtureId: id.nullable(),
});
export const refereeHireListSchema = z.object({ items: z.array(refereeHireRequestSchema) });
export type RefereeHireCreate = z.infer<typeof refereeHireCreateSchema>;
export type RefereeHireDecision = z.infer<typeof refereeHireDecisionSchema>;
export type RefereeHireRequest = z.infer<typeof refereeHireRequestSchema>;

const privateParticipantInput = z
  .object({
    nickname: z.string().trim().min(1).max(80).optional(),
    number: z.number().int().min(1).max(999).optional(),
    role: z.enum(["STARTER", "BENCH"]),
    registeredUsername: refereeUsernameSchema.optional(),
  })
  .strict();
export const privateRefereeFixtureCreateSchema = z
  .object({
    homeName: z.string().trim().min(1).max(100).optional(),
    awayName: z.string().trim().min(1).max(100).optional(),
    homeTeamId: id.optional(),
    awayTeamId: id.optional(),
    scheduledAt: z.string().datetime().optional(),
    hireRequestId: id.optional(),
    home: z.array(privateParticipantInput).max(50),
    away: z.array(privateParticipantInput).max(50),
    // Older clients without a mode still submit lineups.
    rosterMode: z.enum(["LINEUP", "TEAM_ONLY"]).optional(),
    consentAttested: z.literal(true),
  })
  .strict()
  .superRefine(({ rosterMode, home, away, homeName, awayName, homeTeamId, awayTeamId }, ctx) => {
    for (const [path, name, teamId] of [
      ["homeName", homeName, homeTeamId],
      ["awayName", awayName, awayTeamId],
    ] as const) {
      if (Boolean(name) === Boolean(teamId))
        ctx.addIssue({
          code: "custom",
          path: [path],
          message: "Select a HOOMA Team or enter an external team name",
        });
    }
    for (const [side, players] of [
      ["home", home],
      ["away", away],
    ] as const) {
      if (rosterMode === "TEAM_ONLY") {
        if (players.length)
          ctx.addIssue({
            code: "custom",
            path: [side],
            message: "Team-only matches cannot include players",
          });
        continue;
      }
      if (!players.some((player) => player.role === "STARTER"))
        ctx.addIssue({ code: "custom", path: [side], message: "Choose at least one starter" });
      players.forEach((player, index) => {
        if (!player.nickname && !player.registeredUsername)
          ctx.addIssue({
            code: "custom",
            path: [side, index],
            message: "Enter this player’s nickname or HOOMA username",
          });
      });
    }
  });
export type PrivateRefereeFixtureCreate = z.infer<typeof privateRefereeFixtureCreateSchema>;
export const privateRefereeFixtureCreatedSchema = z.object({ id, shareToken: z.string().uuid() });
export const privateRefereeParticipantAddSchema = privateParticipantInput
  .extend({
    side: officiatingSideSchema,
    consentAttested: z.literal(true),
    expectedRevision: revision,
  })
  .strict();
export type PrivateRefereeParticipantAdd = z.infer<typeof privateRefereeParticipantAddSchema>;
export type PrivateRefereeFixtureCreated = z.infer<typeof privateRefereeFixtureCreatedSchema>;

const privateRefereeSideStatsSchema = z.object({
  goals: z.number().int().nonnegative(),
  assists: z.number().int().nonnegative(),
  fouls: z.number().int().nonnegative(),
  yellowCards: z.number().int().nonnegative(),
  redCards: z.number().int().nonnegative(),
  substitutions: z.number().int().nonnegative(),
});
const privateRefereeShareEventSchema = z.object({
  kind: officiatingEventKindSchema,
  side: officiatingSideSchema.nullable(),
  cardKind: officiatingCardKindSchema.nullable(),
  periodNumber: z.number().int().min(1),
  clockSeconds: z.number().int().nonnegative(),
  playerName: z.string().nullable(),
  incomingName: z.string().nullable(),
  assistName: z.string().nullable(),
  ownGoal: z.boolean(),
});
const privateRefereeShareReportSchema = z.object({
  status: z.enum(["SUBMITTED", "RETURNED", "CONFIRMING", "CONFIRMED"]),
  homeScore: z.number().int().nonnegative(),
  awayScore: z.number().int().nonnegative(),
  submittedAt: z.string().datetime(),
  confirmedAt: z.string().datetime().nullable(),
});

const privateRefereeShareBase = {
  homeName: z.string(),
  awayName: z.string(),
  scheduledAt: z.string().datetime().nullable(),
  completed: z.boolean(),
  score: z
    .object({
      home: z.number().int().nonnegative(),
      away: z.number().int().nonnegative(),
    })
    .nullable(),
  redactedLabels: z.array(z.string().regex(/^#[1-9][0-9]{0,2}$/)),
};
export const privateRefereeShareSchema = z.discriminatedUnion("access", [
  z
    .object({
      access: z.literal("TEASER"),
      ...privateRefereeShareBase,
    })
    .strict(),
  z
    .object({
      access: z.literal("FULL"),
      ...privateRefereeShareBase,
      homeBadgeUrl: z.string().nullable().optional(),
      awayBadgeUrl: z.string().nullable().optional(),
      management: z.object({ fixtureId: id, shareToken: z.string().uuid() }).strict().nullable(),
      phase: officiatingPhaseSchema,
      stats: z
        .object({
          home: privateRefereeSideStatsSchema,
          away: privateRefereeSideStatsSchema,
        })
        .nullable(),
      events: z.array(privateRefereeShareEventSchema),
      report: privateRefereeShareReportSchema.nullable(),
    })
    .strict(),
]);
export type PrivateRefereeShare = z.infer<typeof privateRefereeShareSchema>;
