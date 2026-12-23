import { prepareInterfaceOverlay, useHoomaTranslation } from "@hooma/ui/i18n";
import { UserAvatar } from "@hooma/ui/media";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  createProfileApi,
  resolveCanonicalUserPhotoUrl,
  useDismissibleLayer,
  useHoomaFrontend,
  type CanonicalPublicProfile,
} from "@hooma/frontend/profile";
import { formatFootballSkill, PassportBadges } from "./PassportHeader";
import { useProfileText } from "./use-profile-text";
import { UserWhistlePanel } from "./UserWhistlePanel";
import "./user-card.css";

const cardCopy = {
  en: [
    "Yellow cards",
    "Red cards",
    "HOOMA Score",
    "Attendance",
    "Unavailable",
    "Positions",
    "Goals",
  ],
  ar: [
    "البطاقات الصفراء",
    "البطاقات الحمراء",
    "نقاط HOOMA",
    "الحضور",
    "غير متاح",
    "المراكز",
    "الأهداف",
  ],
  de: [
    "Gelbe Karten",
    "Rote Karten",
    "HOOMA-Wertung",
    "Teilnahmen",
    "Nicht verfügbar",
    "Positionen",
    "Tore",
  ],
  es: [
    "Tarjetas amarillas",
    "Tarjetas rojas",
    "Puntuación HOOMA",
    "Asistencias",
    "No disponible",
    "Posiciones",
    "Goles",
  ],
  fr: [
    "Cartons jaunes",
    "Cartons rouges",
    "Score HOOMA",
    "Présences",
    "Indisponible",
    "Postes",
    "Buts",
  ],
  it: [
    "Cartellini gialli",
    "Cartellini rossi",
    "Punteggio HOOMA",
    "Presenze",
    "Non disponibile",
    "Ruoli",
    "Gol",
  ],
  "pt-BR": [
    "Cartões amarelos",
    "Cartões vermelhos",
    "Pontuação HOOMA",
    "Presenças",
    "Indisponível",
    "Posições",
    "Gols",
  ],
} as const;

function Stat({ kind, label, value }: { kind: string; label: string; value: ReactNode }) {
  return (
    <div className="user-card__stat" data-stat={kind}>
      <dt>
        <span>
          <bdi>{label}</bdi>
        </span>
      </dt>
      <dd>
        <bdi>{value}</bdi>
      </dd>
    </div>
  );
}

export function UserCardSheet({
  presentation,
  onClose,
  children,
  actions = [],
  openWhistle = false,
}: {
  presentation: CanonicalPublicProfile["presentation"];
  onClose: () => void;
  children?: ReactNode;
  openWhistle?: boolean;
  /** Intention-dependent actions for this person; the first is the primary button. */
  actions?: { label: string; run: () => void }[] | undefined;
}) {
  const { t, language } = useHoomaTranslation("common");
  const { t: profileText } = useProfileText();
  const fullProfileLabel = profileText("viewFullProfile");
  const [yellow, red, total, attendance, unavailable, positions, goals] =
    cardCopy[language as keyof typeof cardCopy] ?? cardCopy.en;
  const format = new Intl.NumberFormat(language);
  const [action, ...moreActions] = actions;
  const { transport } = useHoomaFrontend();
  const profileApi = useMemo(() => createProfileApi(transport), [transport]);
  const [loadedProfile, setLoadedProfile] = useState<{
    username: string;
    api: typeof profileApi;
    data: CanonicalPublicProfile;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const username = presentation.username;
  const profile =
    loadedProfile?.username === username && loadedProfile.api === profileApi
      ? loadedProfile.data
      : null;
  const statNumber = (value: number | null | undefined) =>
    value == null ? "—" : format.format(value);
  const score = profile?.scoreHasOutcomes ? profile.player?.overallRating : undefined;
  const yellowCount = profile?.cardTotals?.yellowCards;
  const redCount = profile?.cardTotals?.redCards;
  const profileHref = `/profile/${encodeURIComponent(username)}`;
  const identity = profile?.presentation ?? presentation;
  const photo = resolveCanonicalUserPhotoUrl(identity.photoUrl, transport.baseUrl);

  useDismissibleLayer(onClose);

  useEffect(() => {
    void prepareInterfaceOverlay("profile", language).catch(() => undefined);
  }, [language]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoadedProfile(null);
    setFailed(false);
    void profileApi.publicByUsername(username, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setLoadedProfile({ username, api: profileApi, data });
      },
      () => {
        if (!controller.signal.aborted) setFailed(true);
      },
    );
    return () => controller.abort();
  }, [profileApi, username]);

  return (
    <dialog
      ref={dialogRef}
      className="user-card"
      aria-label={`${identity.displayName} User Card`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <article className="user-card__panel">
        <div className="user-card__rail" aria-hidden="true">
          <span>HOOMA CARD</span>
          <i />
        </div>

        <div className="user-card__portrait">
          <div className="user-card__avatar" aria-hidden="true">
            <UserAvatar src={photo} displayName={identity.displayName} />
          </div>
          <button
            type="button"
            className="user-card__close"
            aria-label="Close User Card"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="user-card__body">
          <h2 className="user-card__name">{identity.displayName}</h2>
          <p className="user-card__username">@{identity.username}</p>
          {profile ? <PassportBadges identities={profile.identities} /> : null}
          {identity.bio ? <p className="user-card__bio">{identity.bio}</p> : null}
          <dl className="user-card__stats">
            <Stat
              kind="positions"
              label={positions}
              value={profile?.player?.preferredPositions.join(" · ") || "—"}
            />
            <Stat
              kind="skill"
              label={profileText("skillLevel")}
              value={
                profile?.player ? formatFootballSkill(profile.player.skillLevel, profileText) : "—"
              }
            />
            <Stat
              kind="organized"
              label={t("playGamesOrganized")}
              value={
                profile?.playGamesOrganized != null
                  ? format.format(profile.playGamesOrganized)
                  : "—"
              }
            />
            <Stat
              kind="attended"
              label={t("playAttended")}
              value={profile?.playAttendance ? format.format(profile.playAttendance.attended) : "—"}
            />
            <Stat kind="goals" label={goals} value={statNumber(profile?.goalsScored)} />
            <Stat
              kind="no-shows"
              label={t("playNoShows")}
              value={profile?.playAttendance ? format.format(profile.playAttendance.noShows) : "—"}
            />
          </dl>
          <div className="user-card__cards">
            <span
              role="img"
              aria-label={`${yellow}: ${yellowCount == null ? unavailable : statNumber(yellowCount)}`}
            >
              <i data-card="yellow" aria-hidden="true" />
              <bdi>{statNumber(yellowCount)}</bdi>
            </span>
            <i className="user-card__card-divider" aria-hidden="true" />
            <span
              role="img"
              aria-label={`${red}: ${redCount == null ? unavailable : statNumber(redCount)}`}
            >
              <i data-card="red" aria-hidden="true" />
              <bdi>{statNumber(redCount)}</bdi>
            </span>
          </div>
          {profile?.teams.length ? (
            <ul className="user-card__teams" aria-label="Public Team memberships">
              {profile.teams.map((team) => (
                <li key={team.id}>
                  <Link
                    className="user-card__team"
                    to={`/teams/${encodeURIComponent(team.id)}`}
                    onClick={onClose}
                  >
                    <span className="user-card__crest" aria-hidden="true">
                      {team.badgeUrl ? (
                        <img src={team.badgeUrl} alt="" loading="lazy" />
                      ) : (
                        team.name.slice(0, 1).toUpperCase()
                      )}
                    </span>
                    {team.name}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          <dl className="user-card__scoreboard">
            <div className="user-card__score">
              <dt dir="auto">{total}</dt>
              <dd aria-label={score == null ? unavailable : undefined}>
                <bdi>{statNumber(score)}</bdi>
              </dd>
            </div>
            <div className="user-card__score user-card__score--attendance">
              <dt dir="auto">{attendance}</dt>
              <dd aria-label={profile?.playAttendance ? undefined : unavailable}>
                <bdi>
                  {profile?.playAttendance?.attended != null
                    ? format.format(profile.playAttendance.attended)
                    : "—"}
                </bdi>
              </dd>
            </div>
          </dl>
          {failed ? (
            <p className="user-card__note" role="status">
              Additional profile details are unavailable.
            </p>
          ) : null}
        </div>

        {children}

        <div className="user-card__actions">
          <UserWhistlePanel
            username={username}
            recipientName={identity.displayName}
            compact
            initiallyOpen={openWhistle}
            triggerClassName="user-card__whistle"
          />
          {action ? (
            <button type="button" className="user-card__primary" onClick={action.run}>
              {action.label}
            </button>
          ) : (
            <Link className="user-card__primary" to={profileHref} onClick={onClose}>
              {fullProfileLabel}
            </Link>
          )}
        </div>
        {moreActions.length ? (
          <div className="user-card__more-actions">
            {moreActions.map((more) => (
              <button
                type="button"
                className="user-card__primary"
                onClick={more.run}
                key={more.label}
              >
                {more.label}
              </button>
            ))}
          </div>
        ) : null}
        {action ? (
          <p className="user-card__profile-link">
            <Link to={profileHref} onClick={onClose}>
              {fullProfileLabel}
            </Link>
          </p>
        ) : null}
      </article>
    </dialog>
  );
}
