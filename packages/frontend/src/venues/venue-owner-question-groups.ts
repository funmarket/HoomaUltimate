// Presentation grouping from the approved owner HTML. Field definitions remain in the contracts catalogue.
export const ownerQuestionGroups: Readonly<
  Record<string, readonly (readonly [string, readonly string[]])[]>
> = {
  "rental-padel": [
    ["Padel", ["environment", "surface", "glass-type", "split-court", "floodlights"]],
    ["More about Padel", ["singles-or-doubles"]],
  ],
  "rental-tennis": [
    ["Tennis", ["environment", "surface", "split-court", "floodlights"]],
    ["More about Tennis", ["singles-or-doubles", "ball-machine"]],
  ],
  "rental-pickleball": [
    ["Pickleball", ["environment", "surface", "split-court", "floodlights", "net-included"]],
    ["More about Pickleball", ["dedicated-or-shared-court", "singles-or-doubles"]],
  ],
  "rental-squash": [
    ["Squash", ["environment", "surface", "split-court", "floodlights"]],
    ["More about Squash", ["glass-backed-court", "spectator-seating"]],
  ],
  "rental-badminton": [
    ["Badminton", ["environment", "surface", "split-court", "floodlights", "net-included"]],
    ["More about Badminton", ["singles-or-doubles"]],
  ],
  "rental-table-tennis": [
    ["Table Tennis", ["environment", "table-specification", "table-thickness-mm", "net-included"]],
    ["More about Table Tennis", ["tables-available", "playing-area-m2", "ball-and-net-supplied"]],
  ],
  "rental-touchtennis": [
    ["Touchtennis", ["environment", "surface", "split-court", "floodlights"]],
    ["More about Touchtennis", ["dedicated-or-shared-court", "net-supplied", "singles-or-doubles"]],
  ],
  "rental-racquetball": [
    ["Racquetball", ["environment", "surface", "split-court", "floodlights"]],
    ["More about Racquetball", ["glass-backed-court", "spectator-seating"]],
  ],
  "rental-beach-tennis": [
    [
      "Beach Tennis",
      [
        "environment",
        "surface",
        "courts",
        "net-height-m",
        "net-included",
        "floodlights",
        "coaching-available",
      ],
    ],
  ],
  "rental-basketball": [
    ["Basketball", ["environment", "court-scope", "surface", "scoreboard", "adjustable-hoop"]],
    ["More about Basketball", ["hoop-height-m"]],
  ],
  "rental-volleyball": [
    ["Volleyball", ["environment", "court-scope", "surface", "scoreboard", "net-included"]],
    ["More about Volleyball", ["net-height-m"]],
  ],
  "rental-beach-volleyball": [
    ["Beach Volleyball", ["environment", "court-scope", "surface", "scoreboard", "net-included"]],
    ["More about Beach Volleyball", ["net-height-m"]],
  ],
  "rental-handball": [
    ["Handball", ["environment", "court-scope", "surface", "scoreboard"]],
    ["More about Handball", ["ball-supplied"]],
  ],
  "rental-dodgeball": [
    ["Dodgeball", ["environment", "court-scope", "surface", "scoreboard"]],
    ["More about Dodgeball", ["ball-supplied"]],
  ],
  "rental-sepak-takraw": [
    ["Sepak Takraw", ["environment", "court-scope", "surface", "scoreboard", "net-included"]],
    ["More about Sepak Takraw", ["net-height-m"]],
  ],
  "rental-netball": [
    ["Netball", ["environment", "court-scope", "surface", "scoreboard", "adjustable-hoop"]],
    ["More about Netball", ["ball-supplied"]],
  ],
  "rental-cricket-nets": [
    [
      "Cricket Nets",
      [
        "environment",
        "net-lanes",
        "net-lane-length-m",
        "surface",
        "bowling-machine",
        "net-included",
        "floodlights",
        "coaching-available",
      ],
    ],
  ],
  "rental-baseball-softball-training": [
    [
      "Baseball / Softball Training",
      [
        "environment",
        "resource-type",
        "training-lanes",
        "pitching-machine",
        "net-included",
        "floodlights",
        "coaching-available",
      ],
    ],
  ],
  "rental-field-hockey": [
    [
      "Field Hockey",
      [
        "environment",
        "field-scope",
        "surface",
        "goals-included",
        "floodlights",
        "coaching-available",
      ],
    ],
  ],
  "rental-rugby-training": [
    [
      "Rugby Training",
      [
        "environment",
        "field-scope",
        "surface",
        "posts-included",
        "tackle-pads-included",
        "floodlights",
        "coaching-available",
      ],
    ],
  ],
  "rental-athletics-track-field": [
    [
      "Athletics / Track & Field",
      [
        "environment",
        "track-lanes",
        "track-length-m",
        "surface",
        "event-areas",
        "floodlights",
        "coaching-available",
      ],
    ],
  ],
  "rental-commercial-gym": [
    ["Commercial Gym", ["equipment", "dedicated-women-s-zone", "personal-coaching"]],
    [
      "More about Commercial Gym",
      ["training-zones", "cardio-machines", "changing-and-locker-facilities", "facility-access"],
    ],
  ],
  "rental-24-7-health-club": [
    ["24/7 Health Club", ["equipment", "dedicated-women-s-zone", "personal-coaching"]],
    [
      "More about 24/7 Health Club",
      ["training-zones", "cardio-machines", "changing-and-locker-facilities", "facility-access"],
    ],
  ],
  "rental-crossfit": [
    [
      "CrossFit",
      ["sled-turf-length-m", "skierg", "rowerg", "wall-ball-zone", "sled-push-and-pull"],
    ],
    ["More about CrossFit", ["training-zones", "skierg-rowerg-stations", "coach-available"]],
  ],
  "rental-functional-training": [
    [
      "Functional Training",
      ["training-area", "floor", "accessibility-adaptations", "equipment-included"],
    ],
  ],
  "rental-calisthenics": [
    ["Calisthenics", ["training-area", "floor", "accessibility-adaptations", "equipment-included"]],
  ],
  "rental-open-gym": [["Open Gym", ["equipment", "dedicated-women-s-zone", "personal-coaching"]]],
  "rental-hyrox": [
    ["HYROX", ["sled-turf-length-m", "skierg", "rowerg", "wall-ball-zone", "sled-push-and-pull"]],
    ["More about HYROX", ["training-zones", "skierg-rowerg-stations", "coach-available"]],
  ],
  "rental-indoor-cycling": [
    ["Indoor Cycling", ["bikes", "cleat-compatibility", "smart-trainers", "bike-selection"]],
    ["More about Indoor Cycling", ["smart-trainer-support"]],
  ],
  "rental-smart-trainer": [
    ["Smart trainer", ["bikes", "cleat-compatibility", "smart-trainers", "bike-selection"]],
  ],
  "rental-running-studio": [
    ["Running Studio", ["track-length-m", "treadmills", "indoor-track"]],
    ["More about Running Studio", ["track-or-treadmill", "lane-count"]],
  ],
  "rental-women-only-fitness": [
    ["Women-Only Fitness", ["equipment", "dedicated-women-s-zone", "personal-coaching"]],
    [
      "More about Women-Only Fitness",
      ["training-zones", "cardio-machines", "changing-and-locker-facilities", "facility-access"],
    ],
  ],
  "rental-boxing": [
    [
      "Boxing",
      [
        "training-space",
        "training-area-m2",
        "ability-and-age-groups",
        "instructor-available",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-mma": [
    [
      "MMA",
      [
        "training-space",
        "training-area-m2",
        "ability-and-age-groups",
        "instructor-available",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-muay-thai": [
    [
      "Muay Thai",
      [
        "training-space",
        "training-area-m2",
        "ability-and-age-groups",
        "instructor-available",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-bjj": [
    [
      "BJJ",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-wrestling": [
    [
      "Wrestling",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-kickboxing": [
    [
      "Kickboxing",
      [
        "training-space",
        "training-area-m2",
        "ability-and-age-groups",
        "instructor-available",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-sumo": [
    [
      "Sumo",
      [
        "training-space",
        "training-area-m2",
        "ability-and-age-groups",
        "instructor-available",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-capoeira": [
    [
      "Capoeira",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-karate": [
    [
      "Karate",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "disciplines-offered",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-taekwondo": [
    [
      "Taekwondo",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "disciplines-offered",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-judo": [
    [
      "Judo",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-grappling": [
    [
      "Grappling",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "disciplines-offered",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-jujitsu": [
    [
      "Jujitsu",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-aikido": [
    [
      "Aikido",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-kung-fu-wushu": [
    [
      "Kung Fu / Wushu",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-sambo": [
    [
      "Sambo",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
  ],
  "rental-sport-fencing": [
    [
      "Sport Fencing",
      [
        "environment",
        "fencing-pistes",
        "piste-length-m",
        "weapons-supported",
        "electronic-scoring",
        "protective-gear-supplied",
        "instructor-available",
      ],
    ],
  ],
  "rental-gymnastics": [
    ["Gymnastics", ["apparatus", "age-bands", "access"]],
    [
      "More about Gymnastics",
      ["spring-floor-or-air-track", "foam-pit", "open-gym-or-private-hall"],
    ],
  ],
  "rental-tumbling": [
    ["Tumbling", ["apparatus", "age-bands", "access"]],
    ["More about Tumbling", ["spring-floor-or-air-track", "foam-pit", "open-gym-or-private-hall"]],
  ],
  "rental-acrobatics": [
    ["Acrobatics", ["apparatus", "age-bands", "access"]],
    [
      "More about Acrobatics",
      ["spring-floor-or-air-track", "foam-pit", "open-gym-or-private-hall"],
    ],
  ],
  "rental-parkour": [
    ["Parkour", ["apparatus", "age-bands", "access"]],
    [
      "More about Parkour",
      ["obstacle-levels", "obstacle-apparatus-types", "foam-pit", "open-gym-or-private-hall"],
    ],
  ],
  "rental-ninja": [
    ["Ninja", ["apparatus", "age-bands", "access"]],
    [
      "More about Ninja",
      ["obstacle-levels", "obstacle-apparatus-types", "foam-pit", "open-gym-or-private-hall"],
    ],
  ],
  "rental-cheerleading": [
    ["Cheerleading", ["apparatus", "age-bands", "access"]],
    [
      "More about Cheerleading",
      ["spring-floor-or-air-track", "foam-pit", "open-gym-or-private-hall"],
    ],
  ],
  "rental-horse-riding": [
    [
      "Horse Riding",
      [
        "riding-area",
        "surface",
        "rider-weight-limit-kg",
        "experience-level",
        "own-horse-allowed",
        "vaccination-check-required",
      ],
    ],
    [
      "More about Horse Riding",
      ["arena-or-trail", "arena-surface", "rider-experience", "own-horse-vaccination-rule"],
    ],
  ],
  "rental-dressage": [
    [
      "Dressage",
      [
        "riding-area",
        "surface",
        "rider-weight-limit-kg",
        "experience-level",
        "own-horse-allowed",
        "vaccination-check-required",
      ],
    ],
    [
      "More about Dressage",
      ["arena-or-trail", "arena-surface", "rider-experience", "own-horse-vaccination-rule"],
    ],
  ],
  "rental-jumping": [
    [
      "Jumping",
      [
        "riding-area",
        "surface",
        "rider-weight-limit-kg",
        "experience-level",
        "own-horse-allowed",
        "vaccination-check-required",
      ],
    ],
    [
      "More about Jumping",
      ["arena-or-trail", "arena-surface", "rider-experience", "own-horse-vaccination-rule"],
    ],
  ],
  "rental-trail-ride": [
    [
      "Trail Ride",
      [
        "riding-area",
        "surface",
        "rider-weight-limit-kg",
        "experience-level",
        "own-horse-allowed",
        "vaccination-check-required",
      ],
    ],
    [
      "More about Trail Ride",
      ["arena-or-trail", "arena-surface", "rider-experience", "own-horse-vaccination-rule"],
    ],
  ],
  "rental-pony-club": [
    [
      "Pony Club",
      [
        "riding-area",
        "surface",
        "rider-weight-limit-kg",
        "experience-level",
        "own-horse-allowed",
        "vaccination-check-required",
      ],
    ],
    [
      "More about Pony Club",
      ["arena-or-trail", "arena-surface", "rider-experience", "own-horse-vaccination-rule"],
    ],
  ],
  "rental-stables": [
    [
      "Stables",
      [
        "riding-area",
        "surface",
        "rider-weight-limit-kg",
        "experience-level",
        "own-horse-allowed",
        "vaccination-check-required",
      ],
    ],
    [
      "More about Stables",
      ["arena-or-trail", "arena-surface", "rider-experience", "own-horse-vaccination-rule"],
    ],
  ],
  "rental-bathhouse": [
    ["Bathhouse", ["hot-zone-c", "cold-plunge-c", "session-limit-min", "private-suite"]],
    [
      "More about Bathhouse",
      ["sauna-temperature-c", "cold-plunge-temperature-c", "recovery-zones", "session-policy"],
    ],
  ],
  "rental-sauna-cold-plunge": [
    ["Sauna & Cold Plunge", ["hot-zone-c", "cold-plunge-c", "session-limit-min", "private-suite"]],
    [
      "More about Sauna & Cold Plunge",
      ["sauna-temperature-c", "cold-plunge-temperature-c", "recovery-zones", "session-policy"],
    ],
  ],
  "rental-contrast-therapy": [
    ["Contrast Therapy", ["hot-zone-c", "cold-plunge-c", "session-limit-min", "private-suite"]],
    [
      "More about Contrast Therapy",
      ["sauna-temperature-c", "cold-plunge-temperature-c", "recovery-zones", "session-policy"],
    ],
  ],
  "rental-cryotherapy": [
    ["Cryotherapy", ["chamber-temperature-c", "session-limit-min", "private-suite"]],
    [
      "More about Cryotherapy",
      ["treatment-equipment", "session-policy", "session-duration-minutes"],
    ],
  ],
  "rental-red-light-therapy": [
    ["Red-Light Therapy", ["therapy-stations", "session-limit-min", "private-suite"]],
    [
      "More about Red-Light Therapy",
      ["treatment-equipment", "session-policy", "session-duration-minutes"],
    ],
  ],
  "rental-float-tank": [
    ["Float Tank", ["water-temperature-c", "float-tanks", "session-limit-min", "private-suite"]],
    [
      "More about Float Tank",
      ["treatment-equipment", "session-policy", "session-duration-minutes"],
    ],
  ],
  "rental-rehearsal-studio": [
    [
      "Rehearsal Studio",
      [
        "floor",
        "floor-area-m2",
        "maximum-dancers",
        "spectator-capacity",
        "mirrors",
        "dj-booth",
        "pa-system",
        "stage-lighting",
        "filming-friendly",
      ],
    ],
    ["More about Rehearsal Studio", ["dance-flooring", "area-m2", "sound-system"]],
  ],
  "rental-dance-battle-cypher": [
    [
      "Dance Battle / Cypher",
      [
        "floor",
        "floor-area-m2",
        "maximum-dancers",
        "spectator-capacity",
        "mirrors",
        "dj-booth",
        "pa-system",
        "stage-lighting",
        "filming-friendly",
      ],
    ],
    [
      "More about Dance Battle / Cypher",
      ["dance-flooring", "area-m2", "spectator-seating", "dj-pa", "stage-lights"],
    ],
  ],
  "rental-k-pop-studio": [
    [
      "K-Pop Studio",
      [
        "floor",
        "floor-area-m2",
        "maximum-dancers",
        "spectator-capacity",
        "mirrors",
        "dj-booth",
        "pa-system",
        "stage-lighting",
        "filming-friendly",
      ],
    ],
    ["More about K-Pop Studio", ["dance-flooring", "area-m2", "sound-system"]],
  ],
  "rental-aerial-pole": [
    [
      "Aerial / Pole",
      [
        "floor",
        "floor-area-m2",
        "maximum-dancers",
        "spectator-capacity",
        "mirrors",
        "dj-booth",
        "pa-system",
        "stage-lighting",
        "filming-friendly",
        "rigging-points",
      ],
    ],
    [
      "More about Aerial / Pole",
      ["rig-points-available", "ceiling-height-m", "crash-mats-included", "dance-flooring"],
    ],
  ],
  "rental-dance-floor": [
    [
      "Dance Floor",
      [
        "floor",
        "floor-area-m2",
        "maximum-dancers",
        "spectator-capacity",
        "mirrors",
        "dj-booth",
        "pa-system",
        "stage-lighting",
        "filming-friendly",
      ],
    ],
    ["More about Dance Floor", ["dance-flooring", "area-m2", "sound-system"]],
  ],
  "rental-esports-hotel": [
    [
      "Esports Hotel",
      [
        "squad-tier-players",
        "gpu-specification",
        "refresh-rate-hz",
        "fibre-latency-ms",
        "projector",
        "blackout-curtains",
        "room-service",
      ],
    ],
  ],
  "rental-lan-arena": [
    [
      "LAN Arena",
      ["stations", "gpu-specification", "refresh-rate-hz", "fibre-latency-ms", "projector"],
    ],
    ["More about LAN Arena", ["pc-stations-available", "team-room"]],
  ],
  "rental-sim-racing": [
    [
      "Sim Racing",
      [
        "stations",
        "gpu-specification",
        "refresh-rate-hz",
        "fibre-latency-ms",
        "projector",
        "wheel-and-pedal-setup",
      ],
    ],
    [
      "More about Sim Racing",
      ["rig-type", "wheel-and-pedal-configuration", "cockpit-size-adjustment", "telemetry-display"],
    ],
  ],
  "rental-console-lounge": [
    ["Console Lounge", ["stations", "console-model", "fibre-latency-ms", "projector"]],
    [
      "More about Console Lounge",
      ["console-platforms", "stations-available", "controllers-per-station", "display-size"],
    ],
  ],
  "rental-bootcamp-suite": [
    [
      "Bootcamp Suite",
      ["stations", "gpu-specification", "refresh-rate-hz", "fibre-latency-ms", "projector"],
    ],
    ["More about Bootcamp Suite", ["pc-stations-available", "team-room"]],
  ],
  "rental-hado-ar-dodgeball": [
    [
      "HADO AR Dodgeball",
      [
        "court-length-m",
        "court-width-m",
        "players-per-match",
        "headsets-included",
        "sensors-included",
        "private-sessions",
        "experience-level",
      ],
    ],
    ["More about HADO AR Dodgeball", ["court-dimensions-m", "headsets-and-sensors", "skill-tier"]],
  ],
  "rental-free-roam-vr": [
    [
      "Free-Roam VR",
      [
        "court-length-m",
        "court-width-m",
        "players-per-match",
        "headsets-included",
        "sensors-included",
        "private-sessions",
        "experience-level",
      ],
    ],
    [
      "More about Free-Roam VR",
      ["play-area-m2", "headsets-available", "free-roam-or-seated", "headset-and-controller-model"],
    ],
  ],
  "rental-vr-pods": [
    [
      "VR Pods",
      [
        "court-length-m",
        "court-width-m",
        "players-per-match",
        "headsets-included",
        "sensors-included",
        "private-sessions",
        "experience-level",
      ],
    ],
    [
      "More about VR Pods",
      ["play-area-m2", "headsets-available", "free-roam-or-seated", "headset-and-controller-model"],
    ],
  ],
  "rental-motion-tracking-court": [
    [
      "Motion-Tracking Court",
      [
        "court-length-m",
        "court-width-m",
        "players-per-match",
        "headsets-included",
        "sensors-included",
        "private-sessions",
        "experience-level",
      ],
    ],
    ["More about Motion-Tracking Court", ["play-area-m2", "tracking-equipment", "games-available"]],
  ],
  "rental-bowling": [
    [
      "Bowling",
      [
        "lane-count",
        "cosmic-lighting",
        "automatic-bumpers",
        "adaptive-difficulty",
        "food-and-drink-service",
      ],
    ],
    ["More about Bowling", ["glow-mode", "food-service"]],
  ],
  "rental-billiards": [
    ["Billiards", ["table-count", "glow-mode", "adaptive-difficulty", "food-and-drink-service"]],
    [
      "More about Billiards",
      ["table-or-bay-count", "table-or-board-specification", "equipment-supplied"],
    ],
  ],
  "rental-snooker": [
    ["Snooker", ["table-count", "glow-mode", "adaptive-difficulty", "food-and-drink-service"]],
    [
      "More about Snooker",
      ["table-or-bay-count", "table-or-board-specification", "equipment-supplied"],
    ],
  ],
  "rental-darts": [
    ["Darts", ["bay-count", "glow-mode", "adaptive-difficulty", "food-and-drink-service"]],
    [
      "More about Darts",
      ["table-or-bay-count", "table-or-board-specification", "equipment-supplied"],
    ],
  ],
  "rental-shuffleboard": [
    ["Shuffleboard", ["table-count", "glow-mode", "adaptive-difficulty", "food-and-drink-service"]],
    [
      "More about Shuffleboard",
      ["table-or-bay-count", "table-or-board-specification", "equipment-supplied"],
    ],
  ],
  "rental-tech-mini-golf": [
    ["Tech Mini Golf", ["bay-count", "glow-mode", "adaptive-difficulty", "food-and-drink-service"]],
    [
      "More about Tech Mini Golf",
      ["stations-available", "game-or-course-format", "private-session", "equipment-supplied"],
    ],
  ],
  "rental-game-show": [
    ["Game Show", ["bay-count", "glow-mode", "adaptive-difficulty", "food-and-drink-service"]],
    [
      "More about Game Show",
      ["stations-available", "game-or-course-format", "private-session", "equipment-supplied"],
    ],
  ],
  "rental-arcade-bar": [
    ["Arcade Bar", ["bay-count", "glow-mode", "adaptive-difficulty", "food-and-drink-service"]],
    [
      "More about Arcade Bar",
      ["stations-available", "game-or-course-format", "private-session", "equipment-supplied"],
    ],
  ],
  "rental-curling": [
    ["Curling", ["sheet-count", "glow-mode", "adaptive-difficulty", "food-and-drink-service"]],
    [
      "More about Curling",
      ["stations-available", "game-or-course-format", "private-session", "equipment-supplied"],
    ],
  ],
  "rental-board-games": [
    ["Board Games", ["table-count", "seats-per-table", "game-library", "food-and-drink-service"]],
    ["More about Board Games", ["tables-available", "tiles-or-games-supplied"]],
  ],
  "rental-mahjong": [
    [
      "Mahjong",
      [
        "table-count",
        "seats-per-table",
        "automatic-mahjong-tables",
        "tile-sets-provided",
        "food-and-drink-service",
      ],
    ],
    ["More about Mahjong", ["tables-available", "game-library", "tiles-or-games-supplied"]],
  ],
  "rental-pottery-open-studio": [
    [
      "Pottery Open Studio",
      [
        "pottery-wheels",
        "kiln-available",
        "clay-included",
        "glazing-station",
        "available-tools",
        "materials-included",
      ],
    ],
    [
      "More about Pottery Open Studio",
      ["workstations-available", "kiln-or-tool-access", "glazing-or-firing-turnaround"],
    ],
  ],
  "rental-maker-studio": [
    ["Maker Studio", ["workbenches", "available-tools", "materials-included"]],
    [
      "More about Maker Studio",
      [
        "workstations-available",
        "pottery-wheels-available",
        "kiln-or-tool-access",
        "glazing-or-firing-turnaround",
      ],
    ],
  ],
  "rental-sporting-clays-venue": [
    [
      "Sporting Clays Venue",
      ["bay-count", "glow-mode", "adaptive-difficulty", "food-and-drink-service"],
    ],
    [
      "More about Sporting Clays Venue",
      ["session-briefing", "protective-equipment-supplied", "instructor-available"],
    ],
  ],
  "rental-petanque-boules": [
    [
      "Pétanque / Boules",
      [
        "environment",
        "piste-use",
        "terrain",
        "piste-length-m",
        "piste-width-m",
        "number-of-pistes",
        "play-formats",
        "lighting",
        "boules-included",
        "jack-cochonnet-included",
        "seating",
        "wheelchair-access",
        "coaching-available",
      ],
    ],
  ],
  "rental-jeu-provencal": [
    [
      "Jeu Provençal",
      [
        "environment",
        "piste-use",
        "terrain",
        "piste-length-m",
        "piste-width-m",
        "number-of-pistes",
        "play-formats",
        "lighting",
        "boules-included",
        "jack-cochonnet-included",
        "seating",
        "wheelchair-access",
        "coaching-available",
      ],
    ],
  ],
  "rental-bocce": [
    [
      "Bocce",
      [
        "environment",
        "piste-use",
        "terrain",
        "piste-length-m",
        "piste-width-m",
        "number-of-pistes",
        "play-formats",
        "lighting",
        "boules-included",
        "jack-cochonnet-included",
        "seating",
        "wheelchair-access",
        "coaching-available",
      ],
    ],
  ],
  "rental-paintball": [
    [
      "Paintball",
      [
        "theme-or-setting",
        "difficulty-1-5",
        "languages",
        "group-pricing-tiers",
        "private-arena",
        "starter-rounds",
      ],
    ],
    [
      "More about Paintball",
      ["arena-theme", "session-difficulty-1-5", "private-session", "protective-equipment-supplied"],
    ],
  ],
  "rental-airsoft": [
    [
      "Airsoft",
      [
        "theme-or-setting",
        "difficulty-1-5",
        "languages",
        "group-pricing-tiers",
        "private-arena",
        "starter-rounds",
      ],
    ],
    [
      "More about Airsoft",
      ["arena-theme", "session-difficulty-1-5", "private-session", "protective-equipment-supplied"],
    ],
  ],
  "rental-laser-tag": [
    [
      "Laser Tag",
      ["theme-or-setting", "difficulty-1-5", "languages", "group-pricing-tiers", "private-arena"],
    ],
    [
      "More about Laser Tag",
      ["arena-theme", "session-difficulty-1-5", "private-session", "protective-equipment-supplied"],
    ],
  ],
  "rental-escape-room": [
    [
      "Escape Room",
      ["theme-or-setting", "difficulty-1-5", "languages", "group-pricing-tiers", "private-arena"],
    ],
    ["More about Escape Room", ["room-theme", "session-difficulty-1-5", "private-session"]],
  ],
  "rental-axe-throwing": [
    [
      "Axe Throwing",
      ["theme-or-setting", "difficulty-1-5", "languages", "group-pricing-tiers", "private-arena"],
    ],
    [
      "More about Axe Throwing",
      ["arena-theme", "session-difficulty-1-5", "private-session", "protective-equipment-supplied"],
    ],
  ],
  "rental-nerf-arena": [
    [
      "Nerf Arena",
      [
        "theme-or-setting",
        "difficulty-1-5",
        "languages",
        "group-pricing-tiers",
        "private-arena",
        "starter-rounds",
      ],
    ],
    [
      "More about Nerf Arena",
      ["arena-theme", "session-difficulty-1-5", "private-session", "protective-equipment-supplied"],
    ],
  ],
  "rental-indoor-go-karting": [
    ["Indoor Go-Karting", ["track-length-m", "live-lap-timing", "kart-types"]],
    ["More about Indoor Go-Karting", ["height-requirement-cm"]],
  ],
  "rental-outdoor-go-karting": [
    ["Outdoor Go-Karting", ["track-length-m", "live-lap-timing", "kart-types"]],
    ["More about Outdoor Go-Karting", ["height-requirement-cm"]],
  ],
  "rental-street-kart-tour": [
    [
      "Street Kart Tour",
      [
        "route-length-km",
        "live-lap-timing",
        "kart-types",
        "international-driving-permit-required",
        "guide-included",
      ],
    ],
    ["More about Street Kart Tour", ["route-or-circuit-length-m", "vehicle-types"]],
  ],
  "rental-drift-circuit": [
    ["Drift Circuit", ["track-length-m", "live-lap-timing", "vehicle-type"]],
    ["More about Drift Circuit", ["route-or-circuit-length-m", "vehicle-types", "guide-included"]],
  ],
  "rental-drift-trike": [
    ["Drift Trike", ["track-length-m", "live-lap-timing", "vehicle-type"]],
    ["More about Drift Trike", ["route-or-circuit-length-m", "vehicle-types", "guide-included"]],
  ],
  "rental-quad-buggy-tour": [
    [
      "Quad / Buggy Tour",
      [
        "route-length-km",
        "live-lap-timing",
        "vehicle-type",
        "international-driving-permit-required",
        "guide-included",
      ],
    ],
    ["More about Quad / Buggy Tour", ["route-or-circuit-length-m", "vehicle-types"]],
  ],
  "rental-ski": [
    ["Ski", ["run-grades", "longest-run-m", "lift-access"]],
    ["More about Ski", ["slope-grades", "rental-equipment"]],
  ],
  "rental-snowboard": [
    ["Snowboard", ["run-grades", "longest-run-m", "lift-access"]],
    ["More about Snowboard", ["slope-grades", "rental-equipment"]],
  ],
  "rental-indoor-snow": [
    ["Indoor Snow", ["run-grades", "longest-run-m", "lift-access"]],
    ["More about Indoor Snow", ["slope-grades", "rental-equipment"]],
  ],
  "rental-dry-slope": [
    ["Dry Slope", ["run-grades", "longest-run-m", "lift-access"]],
    ["More about Dry Slope", ["slope-grades", "rental-equipment"]],
  ],
  "rental-ice-rink": [
    ["Ice Rink", ["environment", "ice-area-m2", "skating-aids"]],
    [
      "More about Ice Rink",
      ["rink-area-m2", "ice-or-roller-surface", "allowed-skates", "private-session"],
    ],
  ],
  "rental-roller-rink": [
    ["Roller Rink", ["skate-obstacles", "allowed-wheels", "helmet-required"]],
    [
      "More about Roller Rink",
      ["rink-area-m2", "ice-or-roller-surface", "allowed-skates", "private-session"],
    ],
  ],
  "rental-climbing": [
    ["Climbing", ["wall-height-m", "climbing-grades", "auto-belay", "top-rope"]],
    ["More about Climbing", ["grade-system", "wall-type", "belay-or-mat-provision"]],
  ],
  "rental-bouldering": [
    ["Bouldering", ["wall-height-m", "climbing-grades", "crash-pads"]],
    ["More about Bouldering", ["grade-system", "wall-type", "belay-or-mat-provision"]],
  ],
  "rental-trampoline": [
    ["Trampoline", ["obstacle-zones", "grip-socks-required"]],
    ["More about Trampoline", ["jump-zones", "grip-sock-policy", "supervision"]],
  ],
  "rental-ninja-park": [["Ninja Park", ["obstacle-zones", "grip-socks-required"]]],
  "rental-skatepark": [
    ["Skatepark", ["skate-obstacles", "allowed-wheels", "helmet-required"]],
    ["More about Skatepark", ["protective-gear-supplied", "track-length-m"]],
  ],
  "rental-bmx-pump-track": [
    ["BMX Pump Track", ["skate-obstacles", "allowed-wheels", "helmet-required"]],
    ["More about BMX Pump Track", ["protective-gear-supplied", "track-length-m"]],
  ],
  "rental-swimming": [
    ["Swimming", ["environment", "pool-length-m", "lanes", "lifeguard", "heated-pool"]],
    ["More about Swimming", ["lanes-available", "water-temperature-c", "lifeguard-on-duty"]],
  ],
  "rental-swim-simulator": [
    ["Swim Simulator", ["swim-stations", "adjustable-current", "instructor-present"]],
    [
      "More about Swim Simulator",
      ["swim-current-range", "water-temperature-c", "supervision", "equipment-supplied"],
    ],
  ],
  "rental-surf": [
    ["Surf", ["spot-type", "experience-level", "lifeguard", "rescue-boat"]],
    ["More about Surf", ["board-or-sail-types", "rescue-provision"]],
  ],
  "rental-kitesurf": [
    ["Kitesurf", ["spot-type", "experience-level", "lifeguard", "rescue-boat"]],
    ["More about Kitesurf", ["board-or-sail-types", "rescue-provision"]],
  ],
  "rental-windsurf": [
    ["Windsurf", ["spot-type", "experience-level", "lifeguard", "rescue-boat"]],
    ["More about Windsurf", ["board-or-sail-types", "rescue-provision"]],
  ],
  "rental-wingfoil": [
    ["Wingfoil", ["spot-type", "experience-level", "lifeguard", "rescue-boat"]],
    ["More about Wingfoil", ["board-or-sail-types", "rescue-provision"]],
  ],
  "rental-sup-kayak": [
    ["SUP / Kayak", ["spot-type", "experience-level", "lifeguard", "rescue-boat"]],
    ["More about SUP / Kayak", ["craft-types", "paddlers-per-craft", "guide-included"]],
  ],
  "rental-rafting": [
    ["Rafting", ["spot-type", "experience-level", "lifeguard", "rescue-boat"]],
    ["More about Rafting", ["craft-types", "paddlers-per-craft", "guide-included"]],
  ],
  "rental-paragliding": [
    ["Paragliding", ["launch-elevation-m", "experience-level", "tandem-flights", "guide-included"]],
    ["More about Paragliding", ["flight-format", "equipment-supplied"]],
  ],
  "rental-scuba": [
    [
      "Scuba",
      [
        "spot-type",
        "experience-level",
        "lifeguard",
        "rescue-boat",
        "maximum-depth-m",
        "certification-required",
      ],
    ],
    ["More about Scuba", ["certification-requirement", "rescue-provision"]],
  ],
  "rental-freediving": [
    [
      "Freediving",
      [
        "spot-type",
        "experience-level",
        "lifeguard",
        "rescue-boat",
        "maximum-depth-m",
        "certification-required",
      ],
    ],
    ["More about Freediving", ["certification-requirement", "rescue-provision"]],
  ],
  "rental-batting-center": [
    ["Batting Center", ["batting-bays", "batting-speed-km-h", "adjustable-speed"]],
    ["More about Batting Center", ["pitch-machine-type", "bays-available", "bat-supplied"]],
  ],
  "rental-golf-simulator": [
    ["Golf Simulator", ["simulator-bays", "simulator-model", "equipment-included"]],
    ["More about Golf Simulator", ["bays-available", "course-library", "clubs-supplied"]],
  ],
  "rental-disc-golf": [
    ["Disc Golf", ["holes", "equipment-included"]],
    ["More about Disc Golf", ["course-holes", "course-setting", "equipment-supplied"]],
  ],
  "rental-mallet-golf": [
    ["Mallet Golf", ["holes", "equipment-included"]],
    ["More about Mallet Golf", ["course-holes", "course-setting", "equipment-supplied"]],
  ],
  "rental-archery": [
    ["Archery", ["environment", "range-length-m", "targets"]],
    [
      "More about Archery",
      ["range-setting", "target-distances-m", "coach-available", "equipment-supplied"],
    ],
  ],
  "rental-running-track": [
    ["Running Track", ["track-length-m", "lanes", "surface", "floodlights"]],
    ["More about Running Track", ["track-or-treadmill", "lane-count"]],
  ],
  "rental-outdoor-golf": [
    [
      "Outdoor Golf",
      [
        "holes",
        "resource-type",
        "surface",
        "club-rental-available",
        "accessibility-adaptations",
        "coaching-available",
      ],
    ],
  ],
  "rental-outdoor-mini-golf": [
    [
      "Outdoor Mini-Golf",
      [
        "holes",
        "resource-type",
        "surface",
        "club-rental-available",
        "accessibility-adaptations",
        "coaching-available",
      ],
    ],
  ],
  "gym-commercial-gym": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["Commercial Gym", ["dedicated-women-s-zone", "personal-coaching"]],
    [
      "Facilities",
      [
        "included-zones",
        "resistance-machines",
        "lifting-platforms",
        "personal-training",
        "changing-rooms",
      ],
    ],
    [
      "More about Commercial Gym",
      ["training-zones", "cardio-machines", "changing-and-locker-facilities", "facility-access"],
    ],
  ],
  "gym-24-7-health-club": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["24/7 Health Club", ["dedicated-women-s-zone", "personal-coaching"]],
    [
      "Facilities",
      [
        "included-zones",
        "resistance-machines",
        "lifting-platforms",
        "personal-training",
        "changing-rooms",
      ],
    ],
    [
      "More about 24/7 Health Club",
      ["training-zones", "cardio-machines", "changing-and-locker-facilities", "facility-access"],
    ],
  ],
  "gym-crossfit": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "CrossFit",
      ["sled-turf-length-m", "skierg", "rowerg", "wall-ball-zone", "sled-push-and-pull"],
    ],
    ["Facilities", ["included-zones"]],
    ["More about CrossFit", ["training-zones", "skierg-rowerg-stations", "coach-available"]],
  ],
  "gym-functional-training": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Functional Training",
      ["training-area", "floor", "accessibility-adaptations", "equipment-included"],
    ],
    ["Facilities", ["included-zones"]],
  ],
  "gym-calisthenics": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["Calisthenics", ["training-area", "floor", "accessibility-adaptations", "equipment-included"]],
    ["Facilities", ["included-zones"]],
    [
      "More about Calisthenics",
      ["training-zones", "sled-turf-length-m", "skierg-rowerg-stations", "coach-available"],
    ],
  ],
  "gym-open-gym": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["Open Gym", ["dedicated-women-s-zone", "personal-coaching"]],
    [
      "Facilities",
      [
        "included-zones",
        "resistance-machines",
        "lifting-platforms",
        "personal-training",
        "changing-rooms",
      ],
    ],
  ],
  "gym-hyrox": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["HYROX", ["sled-turf-length-m", "skierg", "rowerg", "wall-ball-zone", "sled-push-and-pull"]],
    ["Facilities", ["included-zones"]],
    ["More about HYROX", ["training-zones", "skierg-rowerg-stations", "coach-available"]],
  ],
  "gym-indoor-cycling": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["Indoor Cycling", ["bikes", "cleat-compatibility", "smart-trainers", "bike-selection"]],
    ["Facilities", ["included-zones"]],
    ["More about Indoor Cycling", ["smart-trainer-support"]],
  ],
  "gym-smart-trainer": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["Smart trainer", ["bikes", "cleat-compatibility", "smart-trainers", "bike-selection"]],
    ["Facilities", ["included-zones"]],
  ],
  "gym-running-studio": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["Running Studio", ["track-length-m", "treadmills", "indoor-track"]],
    ["Facilities", ["included-zones"]],
    ["More about Running Studio", ["track-or-treadmill", "lane-count"]],
  ],
  "gym-women-only-fitness": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["Women-Only Fitness", ["dedicated-women-s-zone", "personal-coaching"]],
    [
      "Facilities",
      [
        "included-zones",
        "resistance-machines",
        "lifting-platforms",
        "personal-training",
        "changing-rooms",
      ],
    ],
    [
      "More about Women-Only Fitness",
      ["training-zones", "cardio-machines", "changing-and-locker-facilities", "facility-access"],
    ],
  ],
  "gym-bathhouse": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["Bathhouse", ["hot-zone-c", "cold-plunge-c", "session-limit-min", "private-suite"]],
    ["Facilities", ["included-zones"]],
    [
      "More about Bathhouse",
      ["sauna-temperature-c", "cold-plunge-temperature-c", "session-policy"],
    ],
  ],
  "gym-sauna-cold-plunge": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["Sauna & Cold Plunge", ["hot-zone-c", "cold-plunge-c", "session-limit-min", "private-suite"]],
    ["Facilities", ["included-zones"]],
    [
      "More about Sauna & Cold Plunge",
      ["sauna-temperature-c", "cold-plunge-temperature-c", "session-policy"],
    ],
  ],
  "gym-contrast-therapy": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["Contrast Therapy", ["hot-zone-c", "cold-plunge-c", "session-limit-min", "private-suite"]],
    ["Facilities", ["included-zones"]],
    [
      "More about Contrast Therapy",
      ["sauna-temperature-c", "cold-plunge-temperature-c", "session-policy"],
    ],
  ],
  "gym-cryotherapy": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["Cryotherapy", ["chamber-temperature-c", "session-limit-min", "private-suite"]],
    ["Facilities", ["included-zones"]],
    [
      "More about Cryotherapy",
      ["treatment-equipment", "session-policy", "session-duration-minutes"],
    ],
  ],
  "gym-red-light-therapy": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["Red-Light Therapy", ["therapy-stations", "session-limit-min", "private-suite"]],
    ["Facilities", ["included-zones"]],
    [
      "More about Red-Light Therapy",
      ["treatment-equipment", "session-policy", "session-duration-minutes"],
    ],
  ],
  "gym-float-tank": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["Float Tank", ["water-temperature-c", "float-tanks", "session-limit-min", "private-suite"]],
    ["Facilities", ["included-zones"]],
    [
      "More about Float Tank",
      ["treatment-equipment", "session-policy", "session-duration-minutes"],
    ],
  ],
  "gym-climbing": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["Climbing", ["wall-height-m", "climbing-grades", "auto-belay", "top-rope"]],
    ["Facilities", ["included-zones"]],
    ["More about Climbing", ["grade-system", "wall-type", "belay-or-mat-provision"]],
  ],
  "gym-bouldering": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    ["Bouldering", ["wall-height-m", "climbing-grades", "crash-pads"]],
    ["Facilities", ["included-zones"]],
    ["More about Bouldering", ["grade-system", "wall-type", "belay-or-mat-provision"]],
  ],
  "gym-boxing": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Boxing",
      [
        "training-space",
        "training-area-m2",
        "ability-and-age-groups",
        "instructor-available",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
    ["More about Boxing", ["ring-or-bag-bay", "training-surface", "spectator-seating"]],
  ],
  "gym-mma": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "MMA",
      [
        "training-space",
        "training-area-m2",
        "ability-and-age-groups",
        "instructor-available",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
    ["More about MMA", ["cage-or-mat", "training-surface", "spectator-seating"]],
  ],
  "gym-muay-thai": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Muay Thai",
      [
        "training-space",
        "training-area-m2",
        "ability-and-age-groups",
        "instructor-available",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
    ["More about Muay Thai", ["ring-or-bag-bay", "training-surface", "spectator-seating"]],
  ],
  "gym-bjj": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "BJJ",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
    ["More about BJJ", ["mat-or-ring-area-m2", "spectator-seating"]],
  ],
  "gym-wrestling": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Wrestling",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
    ["More about Wrestling", ["mat-or-ring-area-m2", "spectator-seating"]],
  ],
  "gym-kickboxing": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Kickboxing",
      [
        "training-space",
        "training-area-m2",
        "ability-and-age-groups",
        "instructor-available",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
    ["More about Kickboxing", ["ring-or-bag-bay", "training-surface", "spectator-seating"]],
  ],
  "gym-sumo": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Sumo",
      [
        "training-space",
        "training-area-m2",
        "ability-and-age-groups",
        "instructor-available",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
    ["More about Sumo", ["training-surface", "mat-or-ring-area-m2", "spectator-seating"]],
  ],
  "gym-capoeira": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Capoeira",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
    ["More about Capoeira", ["mat-or-ring-area-m2", "spectator-seating"]],
  ],
  "gym-karate": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Karate",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "disciplines-offered",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
  ],
  "gym-taekwondo": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Taekwondo",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "disciplines-offered",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
  ],
  "gym-judo": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Judo",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
  ],
  "gym-grappling": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Grappling",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "disciplines-offered",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
  ],
  "gym-jujitsu": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Jujitsu",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
  ],
  "gym-aikido": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Aikido",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
  ],
  "gym-kung-fu-wushu": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Kung Fu / Wushu",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
  ],
  "gym-sambo": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Sambo",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    ["Facilities", ["included-zones"]],
  ],
  "gym-sport-fencing": [
    ["Plan access", ["plan-tier", "access-window", "freeze-days"]],
    [
      "Sport Fencing",
      [
        "environment",
        "fencing-pistes",
        "piste-length-m",
        "weapons-supported",
        "electronic-scoring",
        "protective-gear-supplied",
        "instructor-available",
      ],
    ],
    ["Facilities", ["included-zones"]],
  ],
  "class-tennis-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Tennis Lesson", ["environment", "surface", "split-court", "floodlights"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Tennis Lesson", ["experience-level"]],
  ],
  "class-padel-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Padel Lesson", ["environment", "surface", "glass-type", "split-court", "floodlights"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Padel Lesson", ["experience-level"]],
  ],
  "class-pickleball-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Pickleball Lesson", ["environment", "surface", "split-court", "floodlights", "net-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Pickleball Lesson", ["experience-level"]],
  ],
  "class-beach-tennis-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Beach Tennis Lesson",
      [
        "environment",
        "surface",
        "courts",
        "net-height-m",
        "net-included",
        "floodlights",
        "coaching-available",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-basketball-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Basketball Lesson",
      ["environment", "court-scope", "surface", "scoreboard", "adjustable-hoop"],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Basketball Lesson", ["experience-level"]],
  ],
  "class-volleyball-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Volleyball Lesson", ["environment", "court-scope", "surface", "scoreboard", "net-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Volleyball Lesson", ["experience-level"]],
  ],
  "class-cricket-nets-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Cricket Nets Lesson",
      [
        "environment",
        "net-lanes",
        "net-lane-length-m",
        "surface",
        "bowling-machine",
        "net-included",
        "floodlights",
        "coaching-available",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-baseball-softball-training-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Baseball / Softball Training Lesson",
      [
        "environment",
        "resource-type",
        "training-lanes",
        "pitching-machine",
        "net-included",
        "floodlights",
        "coaching-available",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-field-hockey-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Field Hockey Lesson",
      [
        "environment",
        "field-scope",
        "surface",
        "goals-included",
        "floodlights",
        "coaching-available",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-rugby-training-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Rugby Training Lesson",
      [
        "environment",
        "field-scope",
        "surface",
        "posts-included",
        "tackle-pads-included",
        "floodlights",
        "coaching-available",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-athletics-track-field-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Athletics / Track & Field Lesson",
      [
        "environment",
        "track-lanes",
        "track-length-m",
        "surface",
        "event-areas",
        "floodlights",
        "coaching-available",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-vinyasa-yoga": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Vinyasa Yoga", ["mats-included", "blocks-included", "straps-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Vinyasa Yoga", ["experience-level"]],
  ],
  "class-hatha-yoga": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Hatha Yoga", ["mats-included", "blocks-included", "straps-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Hatha Yoga", ["experience-level"]],
  ],
  "class-ashtanga-yoga": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Ashtanga Yoga", ["mats-included", "blocks-included", "straps-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Ashtanga Yoga", ["experience-level"]],
  ],
  "class-yin-yoga": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Yin Yoga", ["mats-included", "blocks-included", "straps-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Yin Yoga", ["experience-level"]],
  ],
  "class-hot-yoga": [
    [
      "Class setup",
      [
        "class-format",
        "schedule-type",
        "intensity",
        "room-environment",
        "heated-room-c",
        "equipment-policy",
      ],
    ],
    ["Hot Yoga", ["mats-included", "blocks-included", "straps-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Hot Yoga", ["experience-level"]],
  ],
  "class-prenatal-yoga": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Prenatal Yoga", ["mats-included", "blocks-included", "straps-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Prenatal Yoga", ["experience-level"]],
  ],
  "class-mat-pilates": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Mat Pilates", ["mats-included", "blocks-included", "straps-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Mat Pilates", ["stations-available", "experience-level"]],
  ],
  "class-reformer-pilates": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Reformer Pilates", ["reformers", "grip-socks-required"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Reformer Pilates", ["stations-available", "experience-level"]],
  ],
  "class-gentle-movement": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Gentle Movement", ["mats-included", "blocks-included", "straps-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Gentle Movement", ["experience-level", "accessibility-adaptations"]],
  ],
  "class-mobility": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Mobility", ["mats-included", "blocks-included", "straps-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Mobility", ["experience-level", "accessibility-adaptations"]],
  ],
  "class-tai-chi-qigong": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Tai Chi / Qigong", ["mats-included", "blocks-included", "straps-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Tai Chi / Qigong", ["experience-level", "accessibility-adaptations"]],
  ],
  "class-active-aging": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Active Aging", ["mats-included", "blocks-included", "straps-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Active Aging", ["experience-level", "accessibility-adaptations"]],
  ],
  "class-hyrox-prep": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "HYROX Prep",
      [
        "sled-turf-length-m",
        "skierg",
        "rowerg",
        "wall-ball-zone",
        "sled-push-and-pull",
        "spot-selection",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about HYROX Prep", ["training-zones", "experience-level"]],
  ],
  "class-spin": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Spin",
      ["bikes", "cleat-compatibility", "smart-trainers", "bike-selection", "spot-selection"],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-hiit-bootcamp": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["HIIT / Bootcamp", ["training-stations", "spot-selection"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about HIIT / Bootcamp", ["training-zones", "experience-level"]],
  ],
  "class-crossfit-wod": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "CrossFit WOD",
      [
        "sled-turf-length-m",
        "skierg",
        "rowerg",
        "wall-ball-zone",
        "sled-push-and-pull",
        "spot-selection",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about CrossFit WOD", ["training-zones", "experience-level"]],
  ],
  "class-classic-aerobics": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Classic Aerobics",
      [
        "training-area",
        "floor",
        "mirrors",
        "sound-system",
        "accessibility-adaptations",
        "equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-step-aerobics": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Step Aerobics",
      [
        "training-area",
        "floor",
        "mirrors",
        "sound-system",
        "step-platforms-included",
        "accessibility-adaptations",
        "equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-strength-training": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Strength Training",
      [
        "training-area",
        "floor",
        "free-weights",
        "resistance-machines",
        "lifting-platforms",
        "accessibility-adaptations",
        "equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-bodybuilding": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Bodybuilding",
      [
        "training-area",
        "floor",
        "free-weights",
        "resistance-machines",
        "lifting-platforms",
        "accessibility-adaptations",
        "equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-powerlifting": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Powerlifting",
      [
        "training-area",
        "floor",
        "free-weights",
        "resistance-machines",
        "lifting-platforms",
        "accessibility-adaptations",
        "equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-olympic-weightlifting": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Olympic Weightlifting",
      [
        "training-area",
        "floor",
        "free-weights",
        "resistance-machines",
        "lifting-platforms",
        "accessibility-adaptations",
        "equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-functional-training": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Functional Training",
      ["training-area", "floor", "accessibility-adaptations", "equipment-included"],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-circuit-training": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Circuit Training",
      ["training-area", "floor", "accessibility-adaptations", "equipment-included"],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-calisthenics": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Calisthenics", ["training-area", "floor", "accessibility-adaptations", "equipment-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-core-training": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Core Training",
      ["training-area", "floor", "accessibility-adaptations", "equipment-included"],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-mobility-stretching": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Mobility / Stretching",
      ["training-area", "floor", "accessibility-adaptations", "equipment-included"],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-senior-adapted-fitness": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Senior / Adapted Fitness",
      [
        "training-area",
        "floor",
        "chair-support",
        "low-impact-adaptations",
        "accessibility-adaptations",
        "equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-personal-training": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Personal Training",
      ["training-area", "floor", "accessibility-adaptations", "equipment-included"],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-bodypump": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "BodyPump",
      [
        "training-area",
        "floor",
        "free-weights",
        "resistance-machines",
        "lifting-platforms",
        "accessibility-adaptations",
        "equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-bodycombat": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["BodyCombat", ["training-area", "floor", "sound-system", "low-impact-adaptations"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-bodybalance": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "BodyBalance",
      ["training-area", "floor", "mats-included", "blocks-included", "standing-adaptations"],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-rpm": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["RPM", ["bikes", "cleat-compatibility", "smart-trainers", "bike-selection"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-boxing-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Boxing Lesson",
      [
        "training-space",
        "training-area-m2",
        "ability-and-age-groups",
        "instructor-available",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-mma-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "MMA Lesson",
      [
        "training-space",
        "training-area-m2",
        "ability-and-age-groups",
        "instructor-available",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-martial-arts-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Martial Arts Lesson", ["training-space", "spectator-capacity", "hospitality"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    [
      "More about Martial Arts Lesson",
      ["training-surface", "experience-level", "protective-gear-supplied"],
    ],
  ],
  "class-karate-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Karate Lesson",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "disciplines-offered",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-taekwondo-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Taekwondo Lesson",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "disciplines-offered",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-judo-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Judo Lesson",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-grappling-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Grappling Lesson",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "disciplines-offered",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-jujitsu-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Jujitsu Lesson",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-aikido-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Aikido Lesson",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-kung-fu-wushu-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Kung Fu / Wushu Lesson",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-sambo-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Sambo Lesson",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-sport-fencing-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Sport Fencing Lesson",
      [
        "environment",
        "fencing-pistes",
        "piste-length-m",
        "weapons-supported",
        "electronic-scoring",
        "protective-gear-supplied",
        "instructor-available",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-bjj-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "BJJ Lesson",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-wrestling-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Wrestling Lesson",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-capoeira-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Capoeira Lesson",
      [
        "training-space",
        "mat-area-m2",
        "training-surface",
        "ability-and-age-groups",
        "instructor-available",
        "supervision-provided",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-muay-thai-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Muay Thai Lesson",
      [
        "training-space",
        "training-area-m2",
        "ability-and-age-groups",
        "instructor-available",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-kickboxing-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Kickboxing Lesson",
      [
        "training-space",
        "training-area-m2",
        "ability-and-age-groups",
        "instructor-available",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-sumo-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Sumo Lesson",
      [
        "training-space",
        "training-area-m2",
        "ability-and-age-groups",
        "instructor-available",
        "protective-gear-supplied",
        "changing-rooms",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-gymnastics-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Gymnastics Lesson", ["apparatus", "age-bands", "access"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Gymnastics Lesson", ["experience-level", "open-gym-or-private-hall"]],
  ],
  "class-acrobatics-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Acrobatics Lesson", ["apparatus", "age-bands", "access"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Acrobatics Lesson", ["experience-level", "open-gym-or-private-hall"]],
  ],
  "class-horse-riding-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Horse Riding Lesson",
      [
        "riding-area",
        "surface",
        "rider-weight-limit-kg",
        "experience-level",
        "own-horse-allowed",
        "vaccination-check-required",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Horse Riding Lesson", ["arena-or-trail", "rider-experience"]],
  ],
  "class-breathwork": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Breathwork", ["mats-included", "blankets-included", "bolsters-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Breathwork", ["experience-level", "accessibility-adaptations"]],
  ],
  "class-sound-bath": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Sound Bath", ["mats-included", "blankets-included", "bolsters-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Sound Bath", ["experience-level", "accessibility-adaptations"]],
  ],
  "class-wellness-retreat": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Wellness Retreat",
      [
        "mats-included",
        "blocks-included",
        "straps-included",
        "meals-included",
        "stay-included",
        "maximum-students-per-coach",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Wellness Retreat", ["experience-level"]],
  ],
  "class-zumba-classic": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Zumba",
      [
        "training-area",
        "floor",
        "mirrors",
        "sound-system",
        "accessibility-adaptations",
        "equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-strong-zumba": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Strong Zumba",
      [
        "training-area",
        "floor",
        "mirrors",
        "sound-system",
        "accessibility-adaptations",
        "equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-aqua-zumba": [
    ["Class setup", ["class-format", "schedule-type", "intensity", "equipment-policy"]],
    [
      "Aqua Zumba",
      [
        "pool-setting",
        "pool-area-m2",
        "water-depth-m",
        "lifeguard",
        "pool-lift-available",
        "water-weights-included",
        "flotation-equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-zumba-kids": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Kids Zumba",
      [
        "training-area",
        "floor",
        "mirrors",
        "sound-system",
        "age-bands",
        "guardian-viewing-area",
        "accessibility-adaptations",
        "equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-sport-dance": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Sport Dance", ["indoor-shoes-only", "mirrors", "pa-system"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    [
      "More about Sport Dance",
      ["dance-flooring", "partner-or-crew-requirement", "experience-level"],
    ],
  ],
  "class-afrobeats-hip-hop-fitness": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Afrobeats / Hip-Hop Fitness", ["indoor-shoes-only", "mirrors", "pa-system"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    [
      "More about Afrobeats / Hip-Hop Fitness",
      ["dance-flooring", "partner-or-crew-requirement", "experience-level"],
    ],
  ],
  "class-aerobics-step": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Aerobics / Step", ["indoor-shoes-only", "mirrors", "pa-system"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    [
      "More about Aerobics / Step",
      ["dance-flooring", "partner-or-crew-requirement", "experience-level"],
    ],
  ],
  "class-barre": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Barre", ["indoor-shoes-only", "mirrors", "pa-system"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Barre", ["dance-flooring", "partner-or-crew-requirement", "experience-level"]],
  ],
  "class-dancehall": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Dancehall", ["indoor-shoes-only", "mirrors", "pa-system"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Dancehall", ["dance-flooring", "partner-or-crew-requirement", "experience-level"]],
  ],
  "class-breaking": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Breaking", ["crew-or-partner-required", "filming-friendly", "mirrors", "stage-lighting"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Breaking", ["dance-flooring", "partner-or-crew-requirement", "experience-level"]],
  ],
  "class-popping-locking": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Popping / Locking",
      ["crew-or-partner-required", "filming-friendly", "mirrors", "stage-lighting"],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    [
      "More about Popping / Locking",
      ["dance-flooring", "partner-or-crew-requirement", "experience-level"],
    ],
  ],
  "class-contemporary": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Contemporary", ["crew-or-partner-required", "filming-friendly", "mirrors", "stage-lighting"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    [
      "More about Contemporary",
      ["dance-flooring", "partner-or-crew-requirement", "experience-level"],
    ],
  ],
  "class-salsa-bachata": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Salsa / Bachata",
      ["crew-or-partner-required", "filming-friendly", "mirrors", "stage-lighting"],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    [
      "More about Salsa / Bachata",
      ["dance-flooring", "partner-or-crew-requirement", "experience-level"],
    ],
  ],
  "class-ballroom": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Ballroom", ["crew-or-partner-required", "filming-friendly", "mirrors", "stage-lighting"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Ballroom", ["dance-flooring", "partner-or-crew-requirement", "experience-level"]],
  ],
  "class-k-pop": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["K-Pop", ["crew-or-partner-required", "filming-friendly", "mirrors", "stage-lighting"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about K-Pop", ["dance-flooring", "partner-or-crew-requirement", "experience-level"]],
  ],
  "class-aerial-pole": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Aerial / Pole",
      ["crew-or-partner-required", "filming-friendly", "mirrors", "stage-lighting"],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    [
      "More about Aerial / Pole",
      ["dance-flooring", "partner-or-crew-requirement", "experience-level"],
    ],
  ],
  "class-battle-workshop": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Battle Workshop",
      ["crew-or-partner-required", "filming-friendly", "mirrors", "stage-lighting"],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    [
      "More about Battle Workshop",
      ["dance-flooring", "partner-or-crew-requirement", "experience-level"],
    ],
  ],
  "class-dance-intensive": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Dance Intensive",
      [
        "crew-or-partner-required",
        "filming-friendly",
        "mirrors",
        "stage-lighting",
        "meals-included",
        "stay-included",
        "maximum-students-per-coach",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    [
      "More about Dance Intensive",
      ["dance-flooring", "partner-or-crew-requirement", "experience-level"],
    ],
  ],
  "class-zumba-step": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Zumba Step",
      [
        "training-area",
        "floor",
        "mirrors",
        "sound-system",
        "step-platforms-included",
        "accessibility-adaptations",
        "equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-zumba-toning": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Zumba Toning",
      [
        "training-area",
        "floor",
        "mirrors",
        "sound-system",
        "light-weights-included",
        "accessibility-adaptations",
        "equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-zumba-gold": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Zumba Gold",
      [
        "training-area",
        "floor",
        "mirrors",
        "sound-system",
        "chair-support",
        "low-impact-adaptations",
        "accessibility-adaptations",
        "equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-dance-fitness": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Dance Fitness",
      [
        "training-area",
        "floor",
        "mirrors",
        "sound-system",
        "accessibility-adaptations",
        "equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-esports-bootcamp": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Esports Bootcamp",
      [
        "stations",
        "gpu-specification",
        "refresh-rate-hz",
        "fibre-latency-ms",
        "projector",
        "meals-included",
        "stay-included",
        "maximum-students-per-coach",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    [
      "More about Esports Bootcamp",
      ["game-title", "pc-stations-available", "team-or-individual-coaching"],
    ],
  ],
  "class-hado-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "HADO Lesson",
      [
        "court-length-m",
        "court-width-m",
        "players-per-match",
        "headsets-included",
        "sensors-included",
        "private-sessions",
        "experience-level",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about HADO Lesson", ["headsets-and-sensors"]],
  ],
  "class-vr-group-coaching": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "VR Group Coaching",
      [
        "court-length-m",
        "court-width-m",
        "players-per-match",
        "headsets-included",
        "sensors-included",
        "private-sessions",
        "experience-level",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about VR Group Coaching", ["headsets-and-sensors"]],
  ],
  "class-pottery-ceramics-workshop": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Pottery / Ceramics Workshop",
      [
        "pottery-wheels",
        "kiln-available",
        "clay-included",
        "glazing-station",
        "available-tools",
        "materials-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    [
      "More about Pottery / Ceramics Workshop",
      ["project-or-technique", "workstations-available", "glazing-or-firing-turnaround"],
    ],
  ],
  "class-maker-workshop": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Maker Workshop", ["workbenches", "available-tools", "materials-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    [
      "More about Maker Workshop",
      ["project-or-technique", "workstations-available", "glazing-or-firing-turnaround"],
    ],
  ],
  "class-bowling-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Bowling Lesson",
      [
        "lane-count",
        "cosmic-lighting",
        "automatic-bumpers",
        "adaptive-difficulty",
        "food-and-drink-service",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Bowling Lesson", ["experience-level"]],
  ],
  "class-petanque-boules-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Pétanque / Boules Lesson",
      [
        "environment",
        "piste-use",
        "terrain",
        "piste-length-m",
        "piste-width-m",
        "number-of-pistes",
        "play-formats",
        "lighting",
        "boules-included",
        "jack-cochonnet-included",
        "seating",
        "wheelchair-access",
        "coaching-available",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-jeu-provencal-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Jeu Provençal Lesson",
      [
        "environment",
        "piste-use",
        "terrain",
        "piste-length-m",
        "piste-width-m",
        "number-of-pistes",
        "play-formats",
        "lighting",
        "boules-included",
        "jack-cochonnet-included",
        "seating",
        "wheelchair-access",
        "coaching-available",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-bocce-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Bocce Lesson",
      [
        "environment",
        "piste-use",
        "terrain",
        "piste-length-m",
        "piste-width-m",
        "number-of-pistes",
        "play-formats",
        "lighting",
        "boules-included",
        "jack-cochonnet-included",
        "seating",
        "wheelchair-access",
        "coaching-available",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-laser-tag-group-class": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Laser Tag Group Class",
      ["theme-or-setting", "difficulty-1-5", "languages", "group-pricing-tiers", "private-arena"],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    [
      "More about Laser Tag Group Class",
      ["arena-theme", "session-difficulty-1-5", "protective-equipment-supplied"],
    ],
  ],
  "class-karting-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Karting Lesson",
      ["track-length-m", "live-lap-timing", "kart-types", "students-per-instructor"],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Karting Lesson", ["height-requirement-cm"]],
  ],
  "class-climbing-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Climbing Lesson", ["wall-height-m", "climbing-grades", "auto-belay", "top-rope"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Climbing Lesson", ["experience-level", "protective-gear-supplied"]],
  ],
  "class-skateboarding-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Skateboarding Lesson", ["run-grades", "longest-run-m", "lift-access"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Skateboarding Lesson", ["experience-level", "protective-gear-supplied"]],
  ],
  "class-ski-snowboard-clinic": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Ski / Snowboard Clinic",
      [
        "run-grades",
        "longest-run-m",
        "lift-access",
        "meals-included",
        "stay-included",
        "maximum-students-per-coach",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Ski / Snowboard Clinic", ["experience-level", "protective-gear-supplied"]],
  ],
  "class-surf-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Surf Lesson", ["spot-type", "experience-level", "lifeguard", "rescue-boat"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Surf Lesson", ["board-or-sail-types", "rescue-provision"]],
  ],
  "class-kite-windsurf-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Kite / Windsurf Lesson", ["spot-type", "experience-level", "lifeguard", "rescue-boat"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Kite / Windsurf Lesson", ["board-or-sail-types", "rescue-provision"]],
  ],
  "class-swim-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Swim Lesson", ["environment", "pool-length-m", "lanes", "lifeguard", "heated-pool"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Swim Lesson", ["lanes-available", "experience-level", "lifeguard-on-duty"]],
  ],
  "class-aqua-aerobics": [
    ["Class setup", ["class-format", "schedule-type", "intensity", "equipment-policy"]],
    [
      "Aqua Aerobics",
      [
        "pool-setting",
        "pool-area-m2",
        "water-depth-m",
        "lifeguard",
        "pool-lift-available",
        "water-weights-included",
        "flotation-equipment-included",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-golf-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Golf Lesson", ["holes", "equipment-included"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Golf Lesson", ["range-setting", "experience-level"]],
  ],
  "class-archery-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    ["Archery Lesson", ["environment", "range-length-m", "targets"]],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Archery Lesson", ["range-setting", "experience-level"]],
  ],
  "class-surf-kite-camp": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Surf / Kite Camp",
      [
        "spot-type",
        "experience-level",
        "lifeguard",
        "rescue-boat",
        "meals-included",
        "stay-included",
        "maximum-students-per-coach",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
    ["More about Surf / Kite Camp", ["rescue-provision"]],
  ],
  "class-outdoor-golf-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Outdoor Golf Lesson",
      [
        "holes",
        "resource-type",
        "surface",
        "club-rental-available",
        "accessibility-adaptations",
        "coaching-available",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
  "class-outdoor-mini-golf-lesson": [
    [
      "Class setup",
      ["class-format", "schedule-type", "intensity", "room-environment", "equipment-policy"],
    ],
    [
      "Outdoor Mini-Golf Lesson",
      [
        "holes",
        "resource-type",
        "surface",
        "club-rental-available",
        "accessibility-adaptations",
        "coaching-available",
      ],
    ],
    [
      "Instructor & bundles",
      ["instructor-name", "instructor-languages-bcp-47", "certification", "bundle-size"],
    ],
  ],
};
