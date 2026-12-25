import type { ArenaVisit } from "../use-athlete-actions";
import { OwnPassport } from "./OwnPassport";
import { PublicPassport } from "./PublicPassport";

/** One athlete's page: your own to edit, or another's to read, contact and challenge. */
export function AthletePassportPage({
  username,
  ...visit
}: ArenaVisit & { readonly username: string }) {
  return visit.me?.presentation.username.toLowerCase() === username.toLowerCase() ? (
    <OwnPassport />
  ) : (
    <PublicPassport username={username} {...visit} />
  );
}
