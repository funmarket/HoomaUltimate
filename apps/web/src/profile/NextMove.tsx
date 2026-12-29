import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import type { ArenaOwnPassport } from "@hooma/contracts/arena-passport";
import type { ProfileResponse } from "@hooma/contracts/profile";
import type { RideDriverRegistration } from "@hooma/contracts/rides";
import {
  arenaPath,
  CarIcon,
  ChevronRightIcon,
  createArenaPassportApi,
  createRideApi,
  GladiatorsIcon,
  useHoomaFrontend,
} from "@hooma/frontend/profile";
import { DRIVER_REGISTRATION_PATH } from "./driver-registration-path";
import { ProfileIcon } from "./ProfileArtwork";
import { UserCardSheet } from "./UserCardSheet";
import { useProfileText, type ProfileTranslate } from "./use-profile-text";

type TextKey = Parameters<ProfileTranslate>[0];

const moves = {
  player: {
    title: "playerCard",
    description: "nextMovePlayerDescription",
    icon: <ProfileIcon name="card" />,
  },
  passport: {
    title: "athletePassport",
    description: "nextMovePassportDescription",
    icon: <ProfileIcon name="ATHLETE" />,
  },
  gladiator: {
    title: "nextMoveGladiator",
    description: "nextMoveGladiatorDescription",
    icon: <GladiatorsIcon aria-hidden="true" />,
  },
  driver: {
    title: "nextMoveDriver",
    description: "nextMoveDriverDescription",
    icon: <CarIcon aria-hidden="true" />,
  },
  referee: {
    title: "referee",
    description: "nextMoveRefereeDescription",
    icon: <ProfileIcon name="REFEREE" />,
  },
} as const;

type Move = keyof typeof moves;
const moveOrder: readonly Move[] = ["player", "passport", "gladiator", "driver", "referee"];

type Read<T> = T | "unavailable" | null;

function useMoveRead<T>(enabled: boolean, read: (signal: AbortSignal) => Promise<T>): Read<T> {
  const [value, setValue] = useState<Read<T>>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setValue(null);
    void read(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setValue(data);
      },
      () => {
        if (!controller.signal.aborted) setValue("unavailable");
      },
    );
    return () => controller.abort();
  }, [enabled, read]);
  return value;
}

function setupStatus(ready: boolean): TextKey {
  return ready ? "nextMoveReady" : "nextMoveNotSetUp";
}

function readStatus<T>(value: Read<T>, ready: (one: T) => TextKey): TextKey {
  if (value === null) return "nextMoveChecking";
  return value === "unavailable" ? "nextMoveUnavailable" : ready(value);
}

type MoveAction = {
  readonly label: TextKey;
  readonly status: TextKey;
  readonly to?: string;
};

export function NextMove({
  presentation,
  profile,
  profileFailed,
}: {
  readonly presentation: MeResponse["presentation"];
  readonly profile: ProfileResponse | null;
  readonly profileFailed: boolean;
}) {
  const { t } = useProfileText();
  const { transport } = useHoomaFrontend();
  const [selected, setSelected] = useState<Move | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const passportApi = useMemo(() => createArenaPassportApi(transport), [transport]);
  const rideApi = useMemo(() => createRideApi(transport), [transport]);
  const sporting = useMoveRead<ArenaOwnPassport>(
    selected === "passport" || selected === "gladiator",
    passportApi.mine,
  );
  const driver = useMoveRead<RideDriverRegistration>(
    selected === "driver",
    rideApi.getDriverRegistration,
  );
  const passport = sporting === "unavailable" ? null : sporting;
  const hasPlayer = Boolean(profile?.player);
  const hasReferee = profile?.identities.includes("REFEREE") ?? false;
  const hasPassport = Boolean(passport?.fields.sports.length);
  const enrolled = passport?.enrollment.enrolled ?? false;
  const profileStatus = (ready: boolean) =>
    profileFailed ? "nextMoveUnavailable" : profile ? setupStatus(ready) : "nextMoveChecking";
  const passportPath = arenaPath.athlete(presentation.username);

  const actions: Record<Move, MoveAction> = {
    player: {
      label: hasPlayer ? "nextMoveOpenPlayer" : "nextMoveSetUpPlayer",
      status: profileStatus(hasPlayer),
      ...(hasPlayer ? {} : { to: "/profile?edit=1#profile-identity-player" }),
    },
    passport: {
      label: passport && !hasPassport ? "nextMoveSetUpPassport" : "nextMoveOpenPassport",
      status: readStatus(sporting, ({ fields }) =>
        fields.published ? "nextMovePublished" : setupStatus(fields.sports.length > 0),
      ),
      to: passport && !hasPassport ? `${passportPath}?edit=1` : passportPath,
    },
    gladiator: {
      label: passport && !enrolled ? "nextMoveJoinArena" : "nextMoveOpenArena",
      status: readStatus(sporting, ({ enrollment }) => setupStatus(enrollment.enrolled)),
      to: arenaPath.gladiators(),
    },
    driver: {
      label:
        driver && driver !== "unavailable" && !driver.complete
          ? "nextMoveSetUpDriver"
          : "nextMoveManageDriver",
      status: readStatus(driver, ({ complete }) =>
        complete ? "nextMoveReady" : "nextMoveIncomplete",
      ),
      to: DRIVER_REGISTRATION_PATH,
    },
    referee: {
      label: hasReferee ? "refereeCenter" : "nextMoveSetUpReferee",
      status: profileStatus(hasReferee),
      to: hasReferee ? "/referee/center/desk" : "/profile?edit=1#profile-identity-referee",
    },
  };
  const action = selected ? actions[selected] : null;

  return (
    <section className="profile-next-move" aria-labelledby="profile-next-move-heading">
      <h2 id="profile-next-move-heading" dir="auto">
        {t("nextMoveHeading")}
      </h2>
      <div className="profile-command-rail">
        {moveOrder.map((id) => (
          <button
            key={id}
            type="button"
            data-card={id}
            aria-expanded={selected === id}
            aria-controls="profile-next-move-details"
            onClick={() => setSelected((current) => (current === id ? null : id))}
          >
            {moves[id].icon}
            <span dir="auto">{t(moves[id].title)}</span>
            <ChevronRightIcon className="profile-command-rail__arrow" aria-hidden="true" />
          </button>
        ))}
      </div>
      <div id="profile-next-move-details" hidden={!selected}>
        {selected && action ? (
          <div className="profile-next-move__details" dir="auto">
            <header className="profile-panel-heading">
              {moves[selected].icon}
              <div>
                <h3>{t(moves[selected].title)}</h3>
                <p>{t(moves[selected].description)}</p>
              </div>
            </header>
            <p className="muted" role="status">
              {t(action.status)}
            </p>
            {action.status === "nextMoveChecking" ? null : action.to ? (
              <Link
                className="profile-context-link"
                to={action.to}
                state={action.to.startsWith("/profile?") ? { fromProfile: true } : undefined}
              >
                {t(action.label)}
              </Link>
            ) : (
              <button
                className="hooma-outline-control hooma-outline-control--primary"
                type="button"
                aria-haspopup="dialog"
                onClick={() => setCardOpen(true)}
              >
                {t(action.label)}
              </button>
            )}
          </div>
        ) : null}
      </div>
      {cardOpen ? (
        <UserCardSheet
          presentation={presentation}
          onClose={() => setCardOpen(false)}
          showProfileLink={false}
        />
      ) : null}
    </section>
  );
}
