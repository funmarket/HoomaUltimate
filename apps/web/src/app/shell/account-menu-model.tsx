/**
 * Account-navigation presentation composition for the application shell.
 *
 * This module owns no business state and performs no reads: it turns authority facts the
 * shell already holds into the generic sections/items the UI package renders. The shell
 * decides which destinations exist; the canonical domains still decide what the user may do
 * after navigating.
 */
import {
  AccountMenuSettingsIcon,
  AccountMenuPlacesIcon,
  AccountMenuShieldIcon,
  AccountMenuWhistleIcon,
  translate,
  type HoomaAccountMenuSection,
} from "@hooma/ui/shell";

const label = (key: string): string => translate("common", key);

export interface AccountMenuModelInput {
  readonly hasManagedTeams: boolean;
  readonly hasPlatformControlAccess: boolean;
  readonly onCoachControlRoom: () => void;
  readonly onSettings: () => void;
  readonly onMyPlaces?: () => void;
  readonly onWhistleBoard?: () => void;
  readonly onPlatformControlRoom: () => void;
}

export function buildAccountMenuSections(
  input: AccountMenuModelInput,
): readonly HoomaAccountMenuSection[] {
  const sections: HoomaAccountMenuSection[] = [];

  if (input.hasManagedTeams) {
    sections.push({
      id: "control-centers",
      label: label("account.sections.controlCenters"),
      items: [
        {
          id: "coach-control-room",
          title: label("account.items.coachControlRoomTitle"),
          subtitle: label("account.items.coachControlRoom"),
          icon: <AccountMenuWhistleIcon />,
          onSelect: input.onCoachControlRoom,
        },
      ],
    });
  }

  sections.push({
    id: "account",
    label: label("account.sections.account"),
    items: [
      ...(input.onWhistleBoard
        ? [
            {
              id: "my-whistle-board",
              title: label("account.items.whistleBoardTitle"),
              subtitle: label("account.items.whistleBoard"),
              icon: <AccountMenuWhistleIcon />,
              onSelect: input.onWhistleBoard,
            },
          ]
        : []),
      ...(input.onMyPlaces
        ? [
            {
              id: "my-places",
              title: label("account.items.myPlacesTitle"),
              subtitle: label("account.items.myPlaces"),
              icon: <AccountMenuPlacesIcon />,
              onSelect: input.onMyPlaces,
            },
          ]
        : []),
      {
        id: "settings-security",
        title: label("account.items.settingsTitle"),
        subtitle: label("account.items.settings"),
        icon: <AccountMenuSettingsIcon />,
        onSelect: input.onSettings,
      },
    ],
  });

  if (input.hasPlatformControlAccess) {
    sections.push({
      id: "platform",
      label: label("account.sections.platform"),
      items: [
        {
          id: "platform-control-room",
          title: label("account.items.platformControlRoomTitle"),
          subtitle: label("account.items.platformControlRoom"),
          icon: <AccountMenuShieldIcon />,
          onSelect: input.onPlatformControlRoom,
        },
      ],
    });
  }

  return sections;
}
