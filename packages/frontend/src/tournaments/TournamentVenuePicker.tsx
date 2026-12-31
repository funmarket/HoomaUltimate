import type { PublicPitch } from "@hooma/contracts/pitch";
import type { TournamentVenue } from "@hooma/contracts/tournaments";
import { useEffect, useState } from "react";
import { useHoomaFrontend } from "../context";
import { PlayVenuePicker } from "../events/PlayVenuePicker";
import { createPitchApi } from "../pitch/api";
import { TournamentCommunityChoice } from "./TournamentCommunityChoice";

/** Where a tournament or one of its fixtures is played: a pitch, an address on the map, or a HOOMA. */
export function TournamentVenuePicker({
  saved,
}: {
  /** The venue to start from; null while none is chosen. */
  readonly saved: TournamentVenue | null;
}) {
  const { transport } = useHoomaFrontend();
  const [pitches, setPitches] = useState<PublicPitch[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    createPitchApi(transport)
      .list(controller.signal)
      .then(
        (rows) => {
          if (!controller.signal.aborted) setPitches(rows);
        },
        () => undefined,
      );
    return () => controller.abort();
  }, [transport]);
  const community = saved?.kind === "COMMUNITY" ? saved : null;
  return (
    <PlayVenuePicker
      pitches={pitches}
      initialPlaceId={saved?.kind === "PITCH" ? saved.placeId : ""}
      initialPlaceName={saved?.kind === "PITCH" ? saved.name : undefined}
      initialManualVenue={
        saved?.kind === "ADDRESS"
          ? {
              name: saved.name ?? "",
              address: saved.address,
              city: saved.venueCity ?? null,
              countryCode: saved.venueCountryCode ?? null,
            }
          : undefined
      }
      optional
      extra={{
        label: "HOOMA",
        initial: community !== null,
        children: (
          <TournamentCommunityChoice
            saved={community ? { id: community.communityId, name: community.name } : undefined}
          />
        ),
      }}
    />
  );
}
