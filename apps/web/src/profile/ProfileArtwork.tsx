import { useProfileText } from "./use-profile-text";
import type { ReactNode } from "react";
import type { ProfileIdentity } from "@hooma/contracts/profile";
import { passportIdentityLabel } from "./PassportHeader";

type ProfileIconName =
  | ProfileIdentity
  | "camera"
  | "identity"
  | "shield"
  | "card"
  | "passport"
  | "rating"
  | "eye"
  | "plate"
  | "arrow"
  | "back"
  | "profile"
  | "info";

const paths: Record<ProfileIconName, string> = {
  PLAYER:
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5 4 3-2 5h-4l-2-5 4-3ZM12 3v5m9 2-5 1m2 8-4-3m-4 0-4 3m2-8-5-1",
  FAN: "M4 22V3m0 1c5-5 10 5 16 0v11c-6 5-11-5-16 0",
  GAMER:
    "M7 7h10a4 4 0 0 1 4 3.2l1 4.8a2 2 0 0 1-3.4 1.8L16 14H8l-2.6 2.8A2 2 0 0 1 2 15l1-4.8A4 4 0 0 1 7 7Zm0 2.5v4m-2-2h4m7-1h.01m2 2h.01",
  ATHLETE: "M5 14c1-5 3-9 6-11l3 2-1 3-3 1-1 4c3-3 7-4 9-1 2 1 3 3 3 6-3 3-10 4-16 2l-2-3 2-3Z",
  REFEREE: "M5 17a5 5 0 1 0 7-7l5-5 5 3-3 4-5-1m2-7 2-2m3 3 2-1",
  camera: "M4 7h4l2-2h4l2 2h4v12H4V7Zm8 2.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z",
  identity: "m12 2 10 5-10 5L2 7l10-5Zm10 10-10 5-10-5m20 5-10 5-10-5",
  shield: "m12 22 5-3a8 8 0 0 0 4-7V5l-9-3-9 3v7a8 8 0 0 0 4 7l5 3Zm-4-10 3 3 5-6",
  card: "M3 5h18v14H3V5Zm12 5h3m-3 4h3M7 15c0-3 5-3 5 0m-2.5-4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z",
  passport:
    "M5 2h14v20H5V2Zm7 5a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 0c-3 2-3 8 0 10 3-2 3-8 0-10Zm-5 5h10",
  rating: "M3 18a9 9 0 1 1 18 0H3Zm9-3 4-5",
  eye: "M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Zm10-2.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z",
  plate: "M2 6h20v12H2V6Zm4 6h2m3 0h2m3 0h2",
  arrow: "M3 12h17m-6-6 6 6-6 6",
  back: "m15 5-7 7 7 7",
  profile: "M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21v-2a8 6 0 0 1 16 0v2H4Z",
  info: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 9v6m0-10h.01",
};

export function ProfileIcon({ name }: { name: ProfileIconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function ProfileStadiumHeading({
  title,
  children,
  back,
}: {
  title: ReactNode;
  children: ReactNode;
  back?: ReactNode;
}) {
  return (
    <header className="profile-photo-stage profile-stadium-heading">
      <img
        className="profile-stadium-player"
        src="/brand/profile/S02.webp"
        width="660"
        height="880"
        alt=""
      />
      {back}
      <div>
        {title}
        <p>{children}</p>
      </div>
    </header>
  );
}

export function ProfileCrest() {
  return (
    <svg className="profile-crest" viewBox="0 0 72 76" aria-hidden="true" fill="none">
      <path
        d="M36 5 61 13v23c0 15-11 26-25 33C22 62 11 51 11 36V13L36 5Z"
        fill="currentColor"
        fillOpacity=".12"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path d="m36 10 20 7v19c0 12-8 22-20 28-12-6-20-16-20-28V17l20-7Z" stroke="currentColor" />
      <path
        d="M29 36h14m-13-5v19m12-19v19m-15 0h6m6 0h6m-18-19h6m6 0h6"
        stroke="currentColor"
        strokeWidth="3"
      />
      <path d="m36 16 2 4 4 .6-3 3 .7 4-3.7-2-3.7 2 .7-4-3-3 4-.6 2-4Z" fill="currentColor" />
      <path
        d="M7 31c-5 17 4 34 20 38m38-38c5 17-4 34-20 38M5 41l5 4m-4 5 7 4m-3 4 8 4m49-21-5 4m4 5-7 4m3 4-8 4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ProfilePortrait({ avatar, children }: { avatar: ReactNode; children: ReactNode }) {
  return (
    <div className="profile-home-identity__member">
      <div className="profile-home-identity__art" aria-hidden="true" />
      <div className="profile-portrait__avatar">{avatar}</div>
      <div className="profile-portrait__copy">{children}</div>
      <ProfileCrest />
    </div>
  );
}

export function ProfileIdentityLabel({
  identity,
  selected,
}: {
  identity: ProfileIdentity;
  selected: boolean;
}) {
  const { t } = useProfileText();
  return (
    <>
      <ProfileIcon name={identity} />
      <span>{passportIdentityLabel(identity, t)}</span>
      {selected ? (
        <span aria-hidden="true" className="profile-identity-check">
          ✓
        </span>
      ) : null}
    </>
  );
}

const profileInterestKeys = {
  PLAYER: "football",
  FAN: "fan",
  GAMER: "gaming",
  ATHLETE: "athlete",
  REFEREE: "referee",
} as const satisfies Record<ProfileIdentity, string>;

export function ProfileInterests({ identities }: { identities: readonly ProfileIdentity[] }) {
  const { t } = useProfileText();
  return identities.length ? (
    <p className="profile-portrait__interests">
      {identities.map((identity) => t(profileInterestKeys[identity])).join(" • ")}
    </p>
  ) : null;
}
