import type commonEn from "./en/common.js";
import type homeEn from "./en/home.js";
import type pitchEn from "./en/pitch.js";
import type playEn from "./en/play.js";

import type teamsEn from "./en/teams.js";
import type watchEn from "./en/watch.js";

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

/** Every language must carry every English key: the compiler rejects a missing line. */
export type CommonCatalog = Shape<typeof commonEn>;
export type HomeCatalog = Shape<typeof homeEn>;

export type PlayCatalog = Shape<typeof playEn>;

export type WatchCatalog = Shape<typeof watchEn>;
export type TeamsCatalog = Shape<typeof teamsEn>;
export type PitchCatalog = Shape<typeof pitchEn>;
