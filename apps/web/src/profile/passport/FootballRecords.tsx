import type { PlayerMatchRecords } from "@hooma/contracts/officiating";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { ProfileIcon } from "../ProfileArtwork";

/** The owner's own recorded match facts. */
export function FootballRecords({ records }: { readonly records: PlayerMatchRecords }) {
  const { t } = useHoomaTranslation("common");
  const facts: [string, number][] = [
    ["Matches played", records.playedMatches],
    ["Goals", records.goals],
    ["Assists", records.assists],
    ["Fouls", records.fouls],
    ["Yellow cards", records.yellowCards],
    ["Red cards", records.redCards],
  ];
  if (records.playingSeconds !== null)
    facts.push(["Minutes recorded", Math.floor(records.playingSeconds / 60)]);
  return (
    <section className="profile-identities-panel" aria-label="Football records">
      <header className="profile-panel-heading">
        <ProfileIcon name="PLAYER" />
        <div>
          <h2>Football records</h2>
          {records.hoomaScore !== undefined ? (
            <p>
              {t("playerCardStats.score")} <strong>{records.hoomaScore}</strong>
            </p>
          ) : null}
        </div>
      </header>
      {records.liveMatches > 0 ? (
        <p role="status">
          {records.provisionalPlay ? "Includes provisional Play facts" : "Includes live matches"}
        </p>
      ) : null}
      {records.trackedMatches > 0 ? (
        <dl className="profile-records">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}
