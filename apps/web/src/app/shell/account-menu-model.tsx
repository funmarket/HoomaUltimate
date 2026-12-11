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
  AccountMenuShieldIcon,
  AccountMenuWhistleIcon,
  hoomaI18n,
  type HoomaAccountMenuSection,
} from "@hooma/ui";

/** Menu copy is translated; destination names (Coach Control Room, …) stay as BOSS named them. */
const label = (key: string): string => hoomaI18n.t(key, { ns: "common" });

export interface AccountMenuModelInput {
  readonly hasManagedTeams: boolean;
  readonly hasPlatformControlAccess: boolean;
  readonly onCoachControlRoom: () => void;
  readonly onSettings: () => void;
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
          title: "Coach Control Room",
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
              title: "My Whistle Board",
              subtitle: label("account.items.whistleBoard"),
              icon: <AccountMenuWhistleIcon />,
              onSelect: input.onWhistleBoard,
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
          title: "Platform Control Room",
          subtitle: label("account.items.platformControlRoom"),
          icon: <AccountMenuShieldIcon />,
          onSelect: input.onPlatformControlRoom,
        },
      ],
    });
  }

  return sections;
}
