import type { MeResponse } from "@hooma/contracts";
import { OwnPassport } from "./OwnPassport";
import { PublicPassport } from "./PublicPassport";

/** One athlete's page: your own to edit, or another's to read, contact and challenge. */
export function AthletePassportPage({
  username,
  me,
}: {
  readonly username: string;
  readonly me: MeResponse | null;
}) {
  return me?.presentation.username.toLowerCase() === username.toLowerCase() ? (
    <OwnPassport />
  ) : (
    <PublicPassport username={username} />
  );
}
