import "./play-form.css";
import {
  FOOTBALL_FORMATS,
  FOOTBALL_FORMAT_PLAYER_COUNTS,
  footballFormatLabel,
  footballFormatSchema,
  type FootballFormatInput,
} from "@hooma/contracts";
import { useHoomaTranslation } from "@hooma/ui";
import { PlayChoices } from "./PlayChoices";
import { BallIcon } from "./PlayIcons";
import "./play-match.css";

/** The seven football formats as tiles. */
export function PlayFormatChoices({
  value,
  onChange,
}: {
  readonly value: FootballFormatInput;
  readonly onChange: (value: FootballFormatInput) => void;
}) {
  const { t } = useHoomaTranslation("play");
  return (
    <PlayChoices
      legend={t("format")}
      name="format"
      layout="formats"
      value={value}
      onChange={(next) => onChange(footballFormatSchema.parse(next))}
      options={FOOTBALL_FORMATS.map((option) => ({
        value: option,
        label: footballFormatLabel(option),
        icon: <BallIcon />,
        note: t("formatPlayerTotal", { count: FOOTBALL_FORMAT_PLAYER_COUNTS[option] * 2 }),
      }))}
    />
  );
}
