import { useAthletesText, type AthletesTranslate } from "./use-athletes-text";
import { useHoomaFrontend } from "../context";
import { arenaPath } from "../arena/arena-path";
import { usePublishedPassports } from "./directory/use-published-passports";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import type { AthletesMember } from "@hooma/contracts/athletes";

function lastSeenLabel(value: string | null, t: AthletesTranslate): string {
  if (!value) return t("noActivity");
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return t("noActivity");
  const elapsed = Math.max(0, Date.now() - timestamp);
  if (elapsed < 60_000) return t("lastJustNow");
  if (elapsed < 60 * 60_000) return t("lastMinutes", { count: Math.floor(elapsed / 60_000) });
  if (elapsed < 24 * 60 * 60_000)
    return t("lastHours", { count: Math.floor(elapsed / (60 * 60_000)) });
  return t("lastDays", { count: Math.floor(elapsed / (24 * 60 * 60_000)) });
}

export function ActiveAthletesList({
  members,
  founder,
  canManage,
  busy,
  onToggleRole,
  onRemove,
}: {
  readonly members: readonly AthletesMember[];
  readonly founder: boolean;
  readonly canManage: boolean;
  readonly busy: boolean;
  readonly onToggleRole: (member: AthletesMember) => void;
  readonly onRemove: (member: AthletesMember) => void;
}) {
  const { t } = useAthletesText();
  const { transport } = useHoomaFrontend();
  const published = usePublishedPassports(
    members.flatMap(({ presentation }) => (presentation ? [presentation.username] : [])),
  );
  return (
    <div className="active-athletes-list">
      {members.map((member) => {
        const presentation = member.presentation;
        return (
          <div className="active-athlete-row" key={member.userId}>
            <div className="active-athlete-identity">
              <span className="active-athlete-avatar" aria-hidden="true">
                {presentation?.photoUrl ? (
                  <img
                    src={
                      resolveCanonicalUserPhotoUrl(presentation.photoUrl, transport.baseUrl) ??
                      undefined
                    }
                    alt=""
                    loading="lazy"
                  />
                ) : (
                  <span>{presentation?.displayName?.trim().charAt(0).toUpperCase() || "A"}</span>
                )}
              </span>
              <div className="active-athlete-copy">
                {presentation ? (
                  <a
                    className="active-athlete-profile"
                    href={`/profile/${encodeURIComponent(presentation.username)}`}
                  >
                    <strong>{presentation.displayName}</strong>
                    <span>@{presentation.username}</span>
                  </a>
                ) : (
                  <strong>{t("member")}</strong>
                )}
                {presentation && published.has(presentation.username.toLowerCase()) ? (
                  <a
                    className="active-athlete-passport"
                    href={arenaPath.athlete(presentation.username)}
                  >
                    Athlete Passport ›
                  </a>
                ) : null}
                <small className="active-athlete-last-seen">
                  {lastSeenLabel(member.lastSeenAt, t)}
                </small>
              </div>
            </div>
            <div className="active-athlete-meta">
              <span className="active-athlete-role">{t(`role${member.role}`)}</span>
              {canManage && member.role !== "FOUNDER" ? (
                <span className="athletes-request-actions">
                  {founder ? (
                    <button
                      className="athletes-mini-action"
                      disabled={busy}
                      onClick={() => onToggleRole(member)}
                    >
                      {member.role === "MODERATOR" ? t("removeModerator") : t("makeModerator")}
                    </button>
                  ) : null}
                  {founder || member.role === "MEMBER" ? (
                    <button
                      className="athletes-mini-action athletes-mini-action--decline"
                      disabled={busy}
                      onClick={() => onRemove(member)}
                    >
                      {t("removeMember")}
                    </button>
                  ) : null}
                </span>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
