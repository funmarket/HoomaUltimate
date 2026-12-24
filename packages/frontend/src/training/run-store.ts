import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type { OutdoorRun, PlannedRun } from "./run-session";
import { read, remove, write } from "./training-store";

/**
 * What this phone keeps of one athlete's runs: the one in progress, the drawn routes and the place
 * in the plan. The account is part of every key, and none of it is ever sent.
 */
const runKey = (owner: string) => `hooma-training:${owner}:outdoor`;
const routesKey = (owner: string) => `hooma-training:${owner}:routes`;
const planKey = (owner: string) => `hooma-training:${owner}:first-5k`;
const MOST_ROUTES = 20;

export type Route = {
  /** When the run started, as its saved session has it. */
  readonly key: string;
  readonly segments: readonly (readonly GeographicCoordinates[])[];
};
/** Stored as bare pairs, to about a metre: a fifth of the size. */
type StoredRoute = { readonly key: string; readonly lines: readonly [number, number][][] };

export const readOutdoorRun = (owner: string) => read<OutdoorRun>(runKey(owner));

/** On a full phone the drawing goes first; the time and distance stay. */
export function keepOutdoorRun(owner: string, run: OutdoorRun | null): void {
  if (!run) return remove(runKey(owner));
  if (write(runKey(owner), run)) return;
  write(runKey(owner), { ...run, track: { ...run.track, segments: [] } });
}

const storedRoutes = (owner: string) => read<StoredRoute[]>(routesKey(owner)) ?? [];

/** Keeps the newest routes that fit. */
export function keepRoute(owner: string, key: string, segments: Route["segments"]): void {
  const short = (value: number) => Math.round(value * 100_000) / 100_000;
  const lines = segments
    .filter((segment) => segment.length > 1)
    .map((segment) =>
      segment.map(({ latitude, longitude }): [number, number] => [
        short(latitude),
        short(longitude),
      ]),
    );
  if (!lines.length) return;
  const routes = [{ key, lines }, ...storedRoutes(owner).filter((route) => route.key !== key)];
  for (let count = Math.min(MOST_ROUTES, routes.length); count > 0; count -= 1)
    if (write(routesKey(owner), routes.slice(0, count))) return;
}

export const readRoutes = (owner: string): readonly Route[] =>
  storedRoutes(owner).map(({ key, lines }) => ({
    key,
    segments: lines.map((line) => line.map(([latitude, longitude]) => ({ latitude, longitude }))),
  }));

export function dropRoute(owner: string, key: string): void {
  const routes = storedRoutes(owner);
  const left = routes.filter((route) => route.key !== key);
  if (left.length < routes.length) write(routesKey(owner), left);
}

/** Where the athlete is in "First 5 km"; null before the first planned run. */
export const nextPlanned = (owner: string) => read<PlannedRun>(planKey(owner));
export const keepNextPlanned = (owner: string, next: PlannedRun) =>
  void write(planKey(owner), next);
