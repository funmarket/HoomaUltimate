/** Exact sport-specific guest questions, conditional owner capabilities and fit fields
 * mapped from the approved Venues & Classes HTML to the existing persisted activity IDs.
 * This is reference data only; production availability and prices remain server-owned.
 */
export interface VenueGuestQuestion {
  readonly id: string;
  readonly label: string;
  readonly options?: readonly string[];
  readonly min?: number;
  readonly max?: number;
}
export type VenueSafetyFlag = "lessons" | "gear" | "camera" | "women" | "license";
interface ConditionalGuestQuestions {
  readonly field: string;
  readonly mode: "list" | "notBoth" | "enabled";
  readonly remove: readonly string[];
  readonly add: readonly VenueGuestQuestion[];
  readonly order: readonly string[];
}
interface GuestProfile {
  readonly activities: readonly string[];
  readonly questions: readonly VenueGuestQuestion[];
  readonly variants: readonly ConditionalGuestQuestions[];
  readonly flags: readonly VenueSafetyFlag[];
  readonly sizing: readonly VenueGuestQuestion[];
}
export const VENUE_GUEST_PROFILES: readonly GuestProfile[] = [
  {
    activities: [
      "rental-padel",
      "rental-tennis",
      "rental-pickleball",
      "rental-badminton",
      "rental-touchtennis",
    ],
    flags: ["camera", "lessons"],
    questions: [
      {
        id: "guest-what-are-you-playing",
        label: "What are you playing?",
        options: ["Singles", "Doubles", "Practice"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [],
        field: "singles-or-doubles",
        mode: "notBoth",
        order: [],
        remove: ["guest-what-are-you-playing"],
      },
    ],
  },
  {
    activities: ["rental-squash", "rental-table-tennis", "rental-racquetball"],
    flags: ["camera", "lessons"],
    questions: [
      {
        id: "guest-what-are-you-playing",
        label: "What are you playing?",
        options: ["Singles", "Doubles", "Practice"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: [
      "rental-beach-tennis",
      "rental-cricket-nets",
      "rental-baseball-softball-training",
      "rental-field-hockey",
      "rental-rugby-training",
      "rental-athletics-track-field",
      "rental-outdoor-golf",
      "rental-outdoor-mini-golf",
      "class-beach-tennis-lesson",
      "class-cricket-nets-lesson",
      "class-baseball-softball-training-lesson",
      "class-field-hockey-lesson",
      "class-rugby-training-lesson",
      "class-athletics-track-field-lesson",
      "class-outdoor-golf-lesson",
      "class-outdoor-mini-golf-lesson",
    ],
    flags: ["lessons", "gear", "camera", "women"],
    questions: [],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [
          {
            id: "guest-how-will-you-train",
            label: "How will you train?",
            options: ["Self-service", "Request coaching"],
          },
        ],
        field: "coaching-available",
        mode: "enabled",
        order: ["guest-how-will-you-train"],
        remove: [],
      },
    ],
  },
  {
    activities: [
      "rental-basketball",
      "rental-volleyball",
      "rental-beach-volleyball",
      "rental-handball",
      "rental-dodgeball",
      "rental-sepak-takraw",
      "rental-netball",
    ],
    flags: ["camera", "lessons"],
    questions: [
      {
        id: "guest-whats-the-session-for",
        label: "What’s the session for?",
        options: ["Practice", "Friendly game", "Competition"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: [
      "rental-commercial-gym",
      "rental-24-7-health-club",
      "rental-women-only-fitness",
      "rental-bathhouse",
      "rental-sauna-cold-plunge",
      "rental-contrast-therapy",
      "rental-cryotherapy",
      "rental-red-light-therapy",
      "rental-float-tank",
      "gym-commercial-gym",
      "gym-24-7-health-club",
      "gym-crossfit",
      "gym-calisthenics",
      "gym-hyrox",
      "gym-running-studio",
      "gym-women-only-fitness",
      "gym-bathhouse",
      "gym-sauna-cold-plunge",
      "gym-contrast-therapy",
      "gym-cryotherapy",
      "gym-red-light-therapy",
      "gym-float-tank",
      "class-gentle-movement",
      "class-mobility",
      "class-tai-chi-qigong",
      "class-active-aging",
      "class-breathwork",
      "class-sound-bath",
      "class-wellness-retreat",
      "class-aqua-aerobics",
    ],
    flags: ["women"],
    questions: [],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: [
      "rental-crossfit",
      "rental-calisthenics",
      "rental-hyrox",
      "rental-running-studio",
      "rental-running-track",
    ],
    flags: ["women", "lessons"],
    questions: [],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: [
      "rental-functional-training",
      "rental-open-gym",
      "rental-smart-trainer",
      "class-classic-aerobics",
      "class-step-aerobics",
      "class-strength-training",
      "class-bodybuilding",
      "class-powerlifting",
      "class-olympic-weightlifting",
      "class-functional-training",
      "class-circuit-training",
      "class-calisthenics",
      "class-core-training",
      "class-mobility-stretching",
      "class-senior-adapted-fitness",
      "class-personal-training",
      "class-bodypump",
      "class-bodybalance",
      "class-rpm",
      "class-dance-fitness",
    ],
    flags: ["lessons", "gear", "camera", "women"],
    questions: [],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-indoor-cycling"],
    flags: ["gear", "women", "lessons"],
    questions: [
      {
        id: "guest-cleat-preference",
        label: "Cleat preference",
        options: ["No preference", "SPD", "SPD-SL", "Flat pedals"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-boxing", "rental-mma", "rental-muay-thai", "rental-kickboxing"],
    flags: ["camera", "gear", "lessons"],
    questions: [
      {
        id: "guest-how-will-you-train",
        label: "How will you train?",
        options: ["Technique", "Sparring", "Group training"],
      },
    ],
    sizing: [
      {
        id: "size-glove",
        label: "Glove size (oz or S–XL)",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-bjj", "rental-wrestling", "rental-capoeira"],
    flags: ["camera", "lessons"],
    questions: [
      {
        id: "guest-what-is-your-experience",
        label: "What is your experience?",
        options: ["First time", "Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-sumo"],
    flags: ["camera", "lessons"],
    questions: [
      {
        id: "guest-how-will-you-train",
        label: "How will you train?",
        options: ["Technique", "Sparring", "Group training"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-karate", "class-karate-lesson"],
    flags: ["lessons", "gear", "camera", "women"],
    questions: [
      {
        id: "guest-what-is-your-experience",
        label: "What is your experience?",
        options: ["First time", "Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [
          {
            id: "guest-which-discipline",
            label: "Which discipline?",
            options: ["Kata", "Kumite"],
          },
        ],
        field: "disciplines-offered",
        mode: "list",
        order: ["guest-which-discipline", "guest-what-is-your-experience"],
        remove: [],
      },
    ],
  },
  {
    activities: ["rental-taekwondo", "class-taekwondo-lesson"],
    flags: ["lessons", "gear", "camera", "women"],
    questions: [
      {
        id: "guest-what-is-your-experience",
        label: "What is your experience?",
        options: ["First time", "Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [
          {
            id: "guest-which-discipline",
            label: "Which discipline?",
            options: ["Poomsae", "Kyorugi"],
          },
        ],
        field: "disciplines-offered",
        mode: "list",
        order: ["guest-which-discipline", "guest-what-is-your-experience"],
        remove: [],
      },
    ],
  },
  {
    activities: [
      "rental-judo",
      "rental-jujitsu",
      "rental-aikido",
      "rental-kung-fu-wushu",
      "rental-sambo",
      "class-judo-lesson",
      "class-jujitsu-lesson",
      "class-aikido-lesson",
      "class-kung-fu-wushu-lesson",
      "class-sambo-lesson",
      "class-bjj-lesson",
      "class-wrestling-lesson",
      "class-capoeira-lesson",
    ],
    flags: ["lessons", "gear", "camera", "women"],
    questions: [
      {
        id: "guest-what-is-your-experience",
        label: "What is your experience?",
        options: ["First time", "Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-grappling", "class-grappling-lesson"],
    flags: ["lessons", "gear", "camera", "women"],
    questions: [
      {
        id: "guest-what-is-your-experience",
        label: "What is your experience?",
        options: ["First time", "Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [
          {
            id: "guest-which-discipline",
            label: "Which discipline?",
            options: ["Gi", "No-Gi"],
          },
        ],
        field: "disciplines-offered",
        mode: "list",
        order: ["guest-which-discipline", "guest-what-is-your-experience"],
        remove: [],
      },
    ],
  },
  {
    activities: ["rental-sport-fencing", "class-sport-fencing-lesson"],
    flags: ["lessons", "gear", "camera", "women"],
    questions: [],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [
          {
            id: "guest-which-weapon",
            label: "Which weapon?",
            options: ["Foil", "Épée", "Sabre"],
          },
        ],
        field: "weapons-supported",
        mode: "list",
        order: ["guest-which-weapon"],
        remove: [],
      },
    ],
  },
  {
    activities: ["rental-gymnastics"],
    flags: ["gear", "lessons", "camera"],
    questions: [
      {
        id: "guest-which-access-do-you-need",
        label: "Which access do you need?",
        options: ["Open gym", "Private hall"],
      },
    ],
    sizing: [
      {
        id: "size-height",
        label: "Height in cm",
        max: 260,
        min: 40,
      },
      {
        id: "size-weight",
        label: "Weight in kg",
        max: 350,
        min: 10,
      },
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [],
        field: "access",
        mode: "notBoth",
        order: [],
        remove: ["guest-which-access-do-you-need"],
      },
    ],
  },
  {
    activities: ["rental-tumbling", "rental-acrobatics", "rental-cheerleading"],
    flags: ["gear", "lessons", "camera"],
    questions: [
      {
        id: "guest-which-access-do-you-need",
        label: "Which access do you need?",
        options: ["Open gym", "Private hall"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [],
        field: "access",
        mode: "notBoth",
        order: [],
        remove: ["guest-which-access-do-you-need"],
      },
    ],
  },
  {
    activities: ["rental-parkour", "rental-ninja"],
    flags: ["gear", "lessons"],
    questions: [
      {
        id: "guest-which-access-do-you-need",
        label: "Which access do you need?",
        options: ["Open gym", "Private hall"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [],
        field: "access",
        mode: "notBoth",
        order: [],
        remove: ["guest-which-access-do-you-need"],
      },
    ],
  },
  {
    activities: [
      "rental-horse-riding",
      "rental-dressage",
      "rental-jumping",
      "rental-trail-ride",
      "rental-pony-club",
    ],
    flags: ["gear", "lessons"],
    questions: [
      {
        id: "guest-whats-your-riding-level",
        label: "What’s your riding level?",
        options: ["Beginner", "Intermediate", "Experienced"],
      },
    ],
    sizing: [
      {
        id: "size-weight",
        label: "Weight (kg)",
        max: 350,
        min: 10,
      },
      {
        id: "size-helmet",
        label: "Helmet size / head circumference (cm)",
        options: ["XS", "S", "M", "L", "XL", "XXL", "Help me fit"],
      },
    ],
    variants: [
      {
        add: [
          {
            id: "guest-bringing-your-own-horse",
            label: "Bringing your own horse?",
            options: ["Yes", "No"],
          },
        ],
        field: "own-horse-allowed",
        mode: "enabled",
        order: ["guest-whats-your-riding-level", "guest-bringing-your-own-horse"],
        remove: [],
      },
    ],
  },
  {
    activities: ["rental-stables"],
    flags: ["gear", "lessons"],
    questions: [
      {
        id: "guest-whats-your-riding-level",
        label: "What’s your riding level?",
        options: ["Beginner", "Intermediate", "Experienced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [
          {
            id: "guest-bringing-your-own-horse",
            label: "Bringing your own horse?",
            options: ["Yes", "No"],
          },
        ],
        field: "own-horse-allowed",
        mode: "enabled",
        order: ["guest-whats-your-riding-level", "guest-bringing-your-own-horse"],
        remove: [],
      },
    ],
  },
  {
    activities: ["rental-rehearsal-studio", "rental-k-pop-studio", "rental-dance-floor"],
    flags: ["camera", "lessons"],
    questions: [
      {
        id: "guest-studio-use",
        label: "Studio use",
        options: ["Rehearsal", "Workshop", "Battle"],
      },
      {
        id: "guest-what-are-you-organising",
        label: "What are you organising?",
        options: ["Rehearsal", "Workshop", "Battle"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-dance-battle-cypher"],
    flags: ["camera"],
    questions: [
      {
        id: "guest-studio-use",
        label: "Studio use",
        options: ["Rehearsal", "Workshop", "Battle"],
      },
      {
        id: "guest-what-are-you-organising",
        label: "What are you organising?",
        options: ["Rehearsal", "Workshop", "Battle"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-aerial-pole"],
    flags: ["camera", "lessons"],
    questions: [
      {
        id: "guest-what-are-you-organising",
        label: "What are you organising?",
        options: ["Rehearsal", "Workshop", "Battle"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: [
      "rental-esports-hotel",
      "rental-lan-arena",
      "rental-console-lounge",
      "rental-bootcamp-suite",
    ],
    flags: [],
    questions: [
      {
        id: "guest-whats-the-session-for",
        label: "What’s the session for?",
        options: ["Casual play", "Team training", "Tournament"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-sim-racing"],
    flags: ["gear"],
    questions: [
      {
        id: "guest-whats-the-session-for",
        label: "What’s the session for?",
        options: ["Casual play", "Team training", "Tournament"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-hado-ar-dodgeball"],
    flags: ["camera"],
    questions: [
      {
        id: "guest-play-format",
        label: "Play format",
        options: ["1 vs 1", "2 vs 2", "3 vs 3"],
      },
      {
        id: "guest-which-skill-level",
        label: "Which skill level?",
        options: ["First time", "Recreational", "Competitive"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [
          {
            id: "guest-which-access-do-you-need",
            label: "Which access do you need?",
            options: ["Open session", "Private court"],
          },
        ],
        field: "private-sessions",
        mode: "enabled",
        order: ["guest-play-format", "guest-which-access-do-you-need", "guest-which-skill-level"],
        remove: [],
      },
    ],
  },
  {
    activities: ["rental-free-roam-vr", "rental-vr-pods"],
    flags: ["gear"],
    questions: [
      {
        id: "guest-which-skill-level",
        label: "Which skill level?",
        options: ["First time", "Recreational", "Competitive"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [
          {
            id: "guest-which-access-do-you-need",
            label: "Which access do you need?",
            options: ["Open session", "Private court"],
          },
        ],
        field: "private-sessions",
        mode: "enabled",
        order: ["guest-which-access-do-you-need", "guest-which-skill-level"],
        remove: [],
      },
    ],
  },
  {
    activities: ["rental-motion-tracking-court"],
    flags: ["camera"],
    questions: [
      {
        id: "guest-which-skill-level",
        label: "Which skill level?",
        options: ["First time", "Recreational", "Competitive"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [
          {
            id: "guest-which-access-do-you-need",
            label: "Which access do you need?",
            options: ["Open session", "Private court"],
          },
        ],
        field: "private-sessions",
        mode: "enabled",
        order: ["guest-which-access-do-you-need", "guest-which-skill-level"],
        remove: [],
      },
    ],
  },
  {
    activities: ["rental-bowling"],
    flags: ["gear"],
    questions: [
      {
        id: "guest-lane-bumpers",
        label: "Lane bumpers",
        options: ["No preference", "Request bumpers"],
      },
      {
        id: "guest-how-will-you-play",
        label: "How will you play?",
        options: ["Casual game", "Bracket play"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-billiards", "rental-snooker", "rental-darts"],
    flags: [],
    questions: [
      {
        id: "guest-how-will-you-play",
        label: "How will you play?",
        options: ["Casual game", "Bracket play"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: [
      "rental-shuffleboard",
      "rental-tech-mini-golf",
      "rental-game-show",
      "rental-arcade-bar",
      "rental-curling",
      "gym-bjj",
      "gym-wrestling",
      "gym-sumo",
      "gym-capoeira",
      "class-esports-bootcamp",
    ],
    flags: [],
    questions: [],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-board-games", "rental-mahjong"],
    flags: [],
    questions: [
      {
        id: "guest-table-setup",
        label: "Table setup",
        options: ["House equipment", "Bring our own set"],
      },
      {
        id: "guest-how-will-you-play",
        label: "How will you play?",
        options: ["Casual game", "Bracket play"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-pottery-open-studio", "rental-maker-studio"],
    flags: [],
    questions: [
      {
        id: "guest-how-experienced-are-you",
        label: "How experienced are you?",
        options: ["First time", "Independent maker"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-sporting-clays-venue", "class-laser-tag-group-class"],
    flags: ["gear"],
    questions: [],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: [
      "rental-petanque-boules",
      "rental-jeu-provencal",
      "rental-bocce",
      "class-petanque-boules-lesson",
      "class-jeu-provencal-lesson",
      "class-bocce-lesson",
    ],
    flags: ["lessons", "gear", "camera", "women"],
    questions: [
      {
        id: "guest-how-are-you-playing",
        label: "How are you playing?",
        options: ["Singles", "Doubles", "Triples"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [
          {
            id: "guest-would-you-like-coaching",
            label: "Would you like coaching?",
            options: ["Self-service", "Request coaching"],
          },
        ],
        field: "coaching-available",
        mode: "enabled",
        order: ["guest-how-are-you-playing", "guest-would-you-like-coaching"],
        remove: [],
      },
      {
        add: [
          {
            id: "guest-how-are-you-playing",
            label: "How are you playing?",
            options: ["Singles", "Doubles", "Triples"],
          },
        ],
        field: "play-formats",
        mode: "list",
        order: ["guest-how-are-you-playing"],
        remove: ["guest-how-are-you-playing"],
      },
    ],
  },
  {
    activities: ["rental-paintball", "rental-airsoft"],
    flags: ["gear"],
    questions: [
      {
        id: "guest-whats-your-groups-experience",
        label: "What’s your group’s experience?",
        options: ["First time", "Mixed", "Experienced"],
      },
    ],
    sizing: [
      {
        id: "size-helmet",
        label: "Protective gear size",
        options: ["XS", "S", "M", "L", "XL", "XXL", "Help me fit"],
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-laser-tag", "rental-nerf-arena"],
    flags: ["gear"],
    questions: [
      {
        id: "guest-whats-your-groups-experience",
        label: "What’s your group’s experience?",
        options: ["First time", "Mixed", "Experienced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-escape-room"],
    flags: [],
    questions: [
      {
        id: "guest-whats-your-groups-experience",
        label: "What’s your group’s experience?",
        options: ["First time", "Mixed", "Experienced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-axe-throwing"],
    flags: ["gear"],
    questions: [
      {
        id: "guest-whats-your-groups-experience",
        label: "What’s your group’s experience?",
        options: ["First time", "Mixed", "Experienced"],
      },
    ],
    sizing: [
      {
        id: "size-height",
        label: "Height in cm",
        max: 260,
        min: 40,
      },
      {
        id: "size-weight",
        label: "Weight in kg",
        max: 350,
        min: 10,
      },
      {
        id: "size-suit",
        label: "Wetsuit size",
        options: ["XS", "S", "M", "L", "XL", "XXL", "Help me fit"],
      },
    ],
    variants: [],
  },
  {
    activities: [
      "rental-indoor-go-karting",
      "rental-outdoor-go-karting",
      "rental-street-kart-tour",
      "rental-drift-circuit",
      "rental-drift-trike",
      "rental-quad-buggy-tour",
    ],
    flags: ["gear", "license"],
    questions: [
      {
        id: "guest-driver-experience",
        label: "Driver experience?",
        options: ["First time", "Recreational", "Experienced"],
      },
    ],
    sizing: [
      {
        id: "size-height",
        label: "Height (cm)",
        max: 260,
        min: 40,
      },
      {
        id: "size-helmet",
        label: "Helmet size / head circumference (cm)",
        options: ["XS", "S", "M", "L", "XL", "XXL", "Help me fit"],
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-ski", "rental-snowboard", "rental-indoor-snow", "rental-dry-slope"],
    flags: ["gear", "lessons"],
    questions: [
      {
        id: "guest-whats-your-level",
        label: "What’s your level?",
        options: ["Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-height",
        label: "Height (cm)",
        max: 260,
        min: 40,
      },
      {
        id: "size-weight",
        label: "Weight (kg)",
        max: 350,
        min: 10,
      },
      {
        id: "size-shoe",
        label: "Shoe size and system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-ice-rink", "rental-roller-rink", "rental-climbing", "rental-bouldering"],
    flags: ["gear", "lessons"],
    questions: [
      {
        id: "guest-whats-your-level",
        label: "What’s your level?",
        options: ["Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-trampoline"],
    flags: ["gear"],
    questions: [
      {
        id: "guest-whats-your-level",
        label: "What’s your level?",
        options: ["Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-ninja-park"],
    flags: ["lessons", "gear", "camera", "women"],
    questions: [
      {
        id: "guest-whats-your-level",
        label: "What’s your level?",
        options: ["Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-skatepark"],
    flags: ["gear", "lessons"],
    questions: [
      {
        id: "guest-whats-your-level",
        label: "What’s your level?",
        options: ["Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-bmx-pump-track"],
    flags: ["gear", "lessons"],
    questions: [
      {
        id: "guest-whats-your-level",
        label: "What’s your level?",
        options: ["Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-height",
        label: "Height in cm",
        max: 260,
        min: 40,
      },
      {
        id: "size-weight",
        label: "Weight in kg",
        max: 350,
        min: 10,
      },
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-swimming"],
    flags: ["lessons"],
    questions: [],
    sizing: [
      {
        id: "size-height",
        label: "Height in cm",
        max: 260,
        min: 40,
      },
      {
        id: "size-weight",
        label: "Weight in kg",
        max: 350,
        min: 10,
      },
      {
        id: "size-suit",
        label: "Wetsuit size",
        options: ["XS", "S", "M", "L", "XL", "XXL", "Help me fit"],
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-swim-simulator"],
    flags: ["lessons"],
    questions: [
      {
        id: "guest-how-experienced-are-you",
        label: "How experienced are you?",
        options: ["First time", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-height",
        label: "Height in cm",
        max: 260,
        min: 40,
      },
      {
        id: "size-weight",
        label: "Weight in kg",
        max: 350,
        min: 10,
      },
      {
        id: "size-suit",
        label: "Wetsuit size",
        options: ["XS", "S", "M", "L", "XL", "XXL", "Help me fit"],
      },
    ],
    variants: [],
  },
  {
    activities: [
      "rental-surf",
      "rental-kitesurf",
      "rental-windsurf",
      "rental-wingfoil",
      "rental-scuba",
      "rental-freediving",
    ],
    flags: ["gear", "lessons"],
    questions: [
      {
        id: "guest-how-experienced-are-you",
        label: "How experienced are you?",
        options: ["First time", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-height",
        label: "Height (cm)",
        max: 260,
        min: 40,
      },
      {
        id: "size-weight",
        label: "Weight (kg)",
        max: 350,
        min: 10,
      },
      {
        id: "size-wetsuit",
        label: "Wetsuit size (if known)",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-sup-kayak", "rental-rafting"],
    flags: ["gear", "lessons"],
    questions: [
      {
        id: "guest-how-experienced-are-you",
        label: "How experienced are you?",
        options: ["First time", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-height",
        label: "Height in cm",
        max: 260,
        min: 40,
      },
      {
        id: "size-weight",
        label: "Weight in kg",
        max: 350,
        min: 10,
      },
      {
        id: "size-suit",
        label: "Wetsuit size",
        options: ["XS", "S", "M", "L", "XL", "XXL", "Help me fit"],
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-paragliding"],
    flags: ["gear"],
    questions: [
      {
        id: "guest-how-experienced-are-you",
        label: "How experienced are you?",
        options: ["First time", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-batting-center"],
    flags: ["gear", "lessons"],
    questions: [],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-golf-simulator", "rental-archery"],
    flags: ["gear", "lessons"],
    questions: [
      {
        id: "guest-how-experienced-are-you",
        label: "How experienced are you?",
        options: ["First time", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["rental-disc-golf", "rental-mallet-golf"],
    flags: ["lessons"],
    questions: [
      {
        id: "guest-how-experienced-are-you",
        label: "How experienced are you?",
        options: ["First time", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: [
      "gym-functional-training",
      "gym-open-gym",
      "gym-smart-trainer",
      "gym-karate",
      "gym-taekwondo",
      "gym-judo",
      "gym-grappling",
      "gym-jujitsu",
      "gym-aikido",
      "gym-kung-fu-wushu",
      "gym-sambo",
      "gym-sport-fencing",
    ],
    flags: ["women", "gear"],
    questions: [],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["gym-indoor-cycling"],
    flags: ["gear", "women"],
    questions: [],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and system",
      },
    ],
    variants: [],
  },
  {
    activities: ["gym-climbing", "gym-bouldering"],
    flags: ["gear"],
    questions: [],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and system",
      },
    ],
    variants: [],
  },
  {
    activities: ["gym-boxing", "gym-mma", "gym-muay-thai", "gym-kickboxing"],
    flags: ["gear"],
    questions: [],
    sizing: [
      {
        id: "size-glove",
        label: "Glove size (oz or S–XL)",
      },
    ],
    variants: [],
  },
  {
    activities: [
      "class-tennis-lesson",
      "class-padel-lesson",
      "class-pickleball-lesson",
      "class-basketball-lesson",
      "class-volleyball-lesson",
    ],
    flags: ["camera"],
    questions: [
      {
        id: "guest-whats-your-experience-level",
        label: "What’s your experience level?",
        options: ["First time", "Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: [
      "class-vinyasa-yoga",
      "class-hatha-yoga",
      "class-ashtanga-yoga",
      "class-yin-yoga",
      "class-hot-yoga",
      "class-prenatal-yoga",
      "class-mat-pilates",
      "class-reformer-pilates",
    ],
    flags: ["women"],
    questions: [
      {
        id: "guest-have-you-taken-this-class-before",
        label: "Have you taken this class before?",
        options: ["First session", "Returning"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["class-hyrox-prep", "class-hiit-bootcamp", "class-crossfit-wod"],
    flags: ["women"],
    questions: [],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [
          {
            id: "guest-where-would-you-like-to-train",
            label: "Where would you like to train?",
            options: ["Front", "Middle", "Back", "No preference"],
          },
        ],
        field: "spot-selection",
        mode: "enabled",
        order: ["guest-where-would-you-like-to-train"],
        remove: [],
      },
    ],
  },
  {
    activities: ["class-spin"],
    flags: ["gear", "women"],
    questions: [
      {
        id: "guest-cleat-preference",
        label: "Cleat preference",
        options: ["No preference", "SPD", "SPD-SL", "Flat pedals"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and system",
      },
    ],
    variants: [
      {
        add: [
          {
            id: "guest-where-would-you-like-your-bike",
            label: "Where would you like your bike?",
            options: ["Front", "Middle", "Back", "No preference"],
          },
        ],
        field: "spot-selection",
        mode: "enabled",
        order: ["guest-cleat-preference", "guest-where-would-you-like-your-bike"],
        remove: [],
      },
    ],
  },
  {
    activities: ["class-bodycombat"],
    flags: ["lessons", "gear", "camera", "women"],
    questions: [],
    sizing: [
      {
        id: "size-helmet",
        label: "Protective gear size",
        options: ["XS", "S", "M", "L", "XL", "XXL", "Help me fit"],
      },
    ],
    variants: [],
  },
  {
    activities: ["class-boxing-lesson", "class-mma-lesson", "class-martial-arts-lesson"],
    flags: ["gear"],
    questions: [
      {
        id: "guest-whats-your-experience-level",
        label: "What’s your experience level?",
        options: ["First time", "Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-glove",
        label: "Glove size (oz or S–XL)",
      },
    ],
    variants: [],
  },
  {
    activities: ["class-muay-thai-lesson", "class-kickboxing-lesson", "class-sumo-lesson"],
    flags: ["lessons", "gear", "camera", "women"],
    questions: [
      {
        id: "guest-whats-your-experience-level",
        label: "What’s your experience level?",
        options: ["First time", "Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["class-gymnastics-lesson"],
    flags: ["gear"],
    questions: [
      {
        id: "guest-whats-your-experience-level",
        label: "What’s your experience level?",
        options: ["First time", "Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-height",
        label: "Height in cm",
        max: 260,
        min: 40,
      },
      {
        id: "size-weight",
        label: "Weight in kg",
        max: 350,
        min: 10,
      },
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: [
      "class-acrobatics-lesson",
      "class-hado-lesson",
      "class-vr-group-coaching",
      "class-bowling-lesson",
      "class-skateboarding-lesson",
      "class-golf-lesson",
      "class-archery-lesson",
    ],
    flags: ["gear"],
    questions: [
      {
        id: "guest-whats-your-experience-level",
        label: "What’s your experience level?",
        options: ["First time", "Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["class-horse-riding-lesson"],
    flags: ["gear"],
    questions: [
      {
        id: "guest-riding-experience",
        label: "Riding experience",
        options: ["First lesson", "Some experience", "Experienced"],
      },
    ],
    sizing: [
      {
        id: "size-weight",
        label: "Weight (kg)",
        max: 350,
        min: 10,
      },
      {
        id: "size-helmet",
        label: "Helmet size / head circumference (cm)",
        options: ["XS", "S", "M", "L", "XL", "XXL", "Help me fit"],
      },
    ],
    variants: [],
  },
  {
    activities: [
      "class-zumba-classic",
      "class-strong-zumba",
      "class-aqua-zumba",
      "class-zumba-kids",
      "class-zumba-step",
      "class-zumba-toning",
      "class-zumba-gold",
    ],
    flags: ["women"],
    questions: [
      {
        id: "guest-which-pace-suits-you",
        label: "Which pace suits you?",
        options: ["Gentle", "Moderate", "High energy"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["class-sport-dance", "class-afrobeats-hip-hop-fitness", "class-barre"],
    flags: ["camera", "women"],
    questions: [
      {
        id: "guest-which-pace-suits-you",
        label: "Which pace suits you?",
        options: ["Gentle", "Moderate", "High energy"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["class-aerobics-step", "class-dancehall"],
    flags: ["camera", "women"],
    questions: [],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: [
      "class-breaking",
      "class-popping-locking",
      "class-contemporary",
      "class-salsa-bachata",
      "class-ballroom",
      "class-k-pop",
      "class-aerial-pole",
      "class-battle-workshop",
      "class-dance-intensive",
    ],
    flags: ["camera", "women"],
    questions: [],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [
      {
        add: [
          {
            id: "guest-whos-joining-you",
            label: "Who’s joining you?",
            options: ["Partner", "Crew"],
          },
        ],
        field: "crew-or-partner-required",
        mode: "enabled",
        order: ["guest-whos-joining-you"],
        remove: [],
      },
    ],
  },
  {
    activities: ["class-pottery-ceramics-workshop"],
    flags: [],
    questions: [
      {
        id: "guest-ceramics-experience",
        label: "Ceramics experience",
        options: ["First session", "Some experience", "Experienced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["class-maker-workshop"],
    flags: [],
    questions: [
      {
        id: "guest-have-you-taken-this-class-before",
        label: "Have you taken this class before?",
        options: ["First session", "Returning"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and sizing system",
      },
    ],
    variants: [],
  },
  {
    activities: ["class-karting-lesson"],
    flags: ["gear", "license"],
    questions: [
      {
        id: "guest-driving-experience",
        label: "Driving experience",
        options: ["First session", "Driven before"],
      },
    ],
    sizing: [
      {
        id: "size-height",
        label: "Height (cm)",
        max: 260,
        min: 40,
      },
      {
        id: "size-helmet",
        label: "Helmet size / head circumference (cm)",
        options: ["XS", "S", "M", "L", "XL", "XXL", "Help me fit"],
      },
    ],
    variants: [],
  },
  {
    activities: ["class-climbing-lesson"],
    flags: ["gear"],
    questions: [
      {
        id: "guest-climbing-experience",
        label: "Climbing experience",
        options: ["First session", "Some experience", "Experienced"],
      },
    ],
    sizing: [
      {
        id: "size-shoe",
        label: "Shoe size and system",
      },
    ],
    variants: [],
  },
  {
    activities: ["class-ski-snowboard-clinic"],
    flags: ["gear"],
    questions: [
      {
        id: "guest-whats-your-experience-level",
        label: "What’s your experience level?",
        options: ["First time", "Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-height",
        label: "Height (cm)",
        max: 260,
        min: 40,
      },
      {
        id: "size-weight",
        label: "Weight (kg)",
        max: 350,
        min: 10,
      },
      {
        id: "size-shoe",
        label: "Shoe size and system",
      },
    ],
    variants: [],
  },
  {
    activities: ["class-surf-lesson", "class-kite-windsurf-lesson", "class-surf-kite-camp"],
    flags: ["gear"],
    questions: [
      {
        id: "guest-water-sport-experience",
        label: "Water-sport experience",
        options: ["First lesson", "Some experience", "Experienced"],
      },
    ],
    sizing: [
      {
        id: "size-height",
        label: "Height (cm)",
        max: 260,
        min: 40,
      },
      {
        id: "size-weight",
        label: "Weight (kg)",
        max: 350,
        min: 10,
      },
      {
        id: "size-wetsuit",
        label: "Wetsuit size (if known)",
      },
    ],
    variants: [],
  },
  {
    activities: ["class-swim-lesson"],
    flags: ["women"],
    questions: [
      {
        id: "guest-whats-your-experience-level",
        label: "What’s your experience level?",
        options: ["First time", "Beginner", "Intermediate", "Advanced"],
      },
    ],
    sizing: [
      {
        id: "size-height",
        label: "Height in cm",
        max: 260,
        min: 40,
      },
      {
        id: "size-weight",
        label: "Weight in kg",
        max: 350,
        min: 10,
      },
      {
        id: "size-suit",
        label: "Wetsuit size",
        options: ["XS", "S", "M", "L", "XL", "XXL", "Help me fit"],
      },
    ],
    variants: [],
  },
];
