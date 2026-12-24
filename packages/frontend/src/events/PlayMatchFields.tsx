import "./play-form.css";
import {
  FOOTBALL_FORMAT_PLAYER_COUNTS,
  footballFormatLabel,
  footballFormatSchema,
} from "@hooma/contracts";
import type { playPitchSurfaceSchema } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { useState } from "react";
import { PlayChoices } from "./PlayChoices";
import { PlayFormatChoices } from "./PlayFormatChoices";
import { surfaceIcon } from "./PlayIcons";
import { PlayStepper } from "./PlayStepper";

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
      <PlayFormatChoices
        value={format}
        onChange={(picked) => {
          setFormat(picked);
          // A format fills its full roster; the organiser can still change or clear it.
          setCapacity(String(FOOTBALL_FORMAT_PLAYER_COUNTS[picked] * 2));
        }}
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
      <PlayStepper
        label={t("capacity")}
        name="capacity"
        min={1}
        max={1000}
        blank={10}
        value={capacity}
        onChange={setCapacity}
      >
        <bdi>{footballFormatLabel(format)}</bdi> {t("playFullRoster")}
      </PlayStepper>
    </>
  );
}
