import "./play-form.css";
import {
  FOOTBALL_FORMATS,
  FOOTBALL_FORMAT_PLAYER_COUNTS,
  footballFormatLabel,
  footballFormatSchema,
} from "@hooma/contracts";
import type { playPitchSurfaceSchema } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { useState } from "react";
import { PlayCapacityStepper } from "./PlayCapacityStepper";
import { PlayChoices } from "./PlayChoices";
import { BallIcon, surfaceIcon } from "./PlayIcons";
import "./play-match.css";

// Every surface the contract allows, in the order the design shows them.
const SURFACE_ORDER = [
  "NATURAL_GRASS",
  "SYNTHETIC_TURF",
  "HYBRID",
  "HARD_OR_INFORMAL",
  "OTHER",
] as const satisfies readonly (typeof playPitchSurfaceSchema.options)[number][];

const SKILLS = [
  ["MIXED", "mixed", 2],
  ["BEGINNER", "beginner", 1],
  ["INTERMEDIATE", "intermediate", 2],
  ["ADVANCED", "advanced", 3],
] as const;

/** Format, surface, level and player count. */
export function PlayMatchFields({
  prefill,
}: {
  readonly prefill: {
    readonly format: string;
    readonly pitchSurface: string;
    readonly skillLevel: string;
    readonly capacity: string;
    readonly isPlayAgain: boolean;
  };
}) {
  const { t } = useHoomaTranslation("play");
  // A link can carry anything; an unknown value falls back like an absent one.
  const initial = footballFormatSchema.safeParse(prefill.format).data ?? "FIVE_V_FIVE";
  const skill = SKILLS.find(([value]) => value === prefill.skillLevel)?.[0] ?? "MIXED";
  const [format, setFormat] = useState(initial);
  const [capacity, setCapacity] = useState(
    // A replayed match without a limit stays without one.
    prefill.capacity ||
      (prefill.isPlayAgain ? "" : String(FOOTBALL_FORMAT_PLAYER_COUNTS[initial] * 2)),
  );
  return (
    <>
      <PlayChoices
        legend={t("format")}
        name="format"
        layout="formats"
        value={format}
        onChange={(next) => {
          const picked = footballFormatSchema.parse(next);
          setFormat(picked);
          // A format fills its full roster; the organiser can still change or clear it.
          setCapacity(String(FOOTBALL_FORMAT_PLAYER_COUNTS[picked] * 2));
        }}
        options={FOOTBALL_FORMATS.map((option) => ({
          value: option,
          label: footballFormatLabel(option),
          icon: <BallIcon />,
          note: t("formatPlayerTotal", { count: FOOTBALL_FORMAT_PLAYER_COUNTS[option] * 2 }),
        }))}
      />
      <PlayChoices
        legend={t("pitchSurface")}
        name="pitchSurface"
        layout="rail"
        required
        defaultValue={prefill.pitchSurface}
        options={SURFACE_ORDER.map((surface) => ({
          value: surface,
          label: t(`pitchSurface_${surface}`),
          icon: surfaceIcon(surface),
        }))}
      />
      <PlayChoices
        legend={t("skill")}
        name="skillLevel"
        layout="levels"
        defaultValue={skill}
        options={SKILLS.map(([value, key, level]) => ({
          value,
          label: t(key),
          icon: (
            <span className="play-signal" data-level={level} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          ),
        }))}
      />
      <PlayCapacityStepper value={capacity} onChange={setCapacity}>
        <bdi>{footballFormatLabel(format)}</bdi> {t("playFullRoster")}
      </PlayCapacityStepper>
    </>
  );
}
