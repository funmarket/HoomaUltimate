import {
  FOOTBALL_FORMATS,
  footballFormatLabel,
  type FootballFormatInput,
} from "@hooma/contracts/football-format";
import {
  pitchListingFacilitySchema,
  pitchResourceEnvironmentSchema,
  pitchResourceSurfaceTypeSchema,
  type PitchListingDetails,
} from "@hooma/contracts/pitch";
import { usePitchText } from "./use-pitch-text";

export type PitchListingDetailsDraft = {
  readonly environment: PitchListingDetails["environment"] | null;
  readonly surfaceType: PitchListingDetails["surfaceType"] | null;
  readonly formats: readonly FootballFormatInput[];
  readonly facilities: readonly PitchListingDetails["facilities"][number][];
};

export function emptyPitchListingDetails(): PitchListingDetailsDraft {
  return { environment: null, surfaceType: null, formats: [], facilities: [] };
}

export function completePitchListingDetails(
  draft: PitchListingDetailsDraft,
): PitchListingDetails | null {
  if (!draft.environment || !draft.surfaceType || !draft.formats.length)
    return null;
  return {
    environment: draft.environment,
    surfaceType: draft.surfaceType,
    formats: [...draft.formats],
    facilities: [...draft.facilities],
  };
}

export function PitchListingDetailsFields({
  value,
  onChange,
}: {
  readonly value: PitchListingDetailsDraft;
  readonly onChange: (value: PitchListingDetailsDraft) => void;
}) {
  const { t } = usePitchText();
  const toggle = <T extends string>(items: readonly T[], item: T) =>
    items.includes(item)
      ? items.filter((value) => value !== item)
      : [...items, item];

  return (
    <div className="pitch-add-details">
      <fieldset className="play-group">
        <legend>{t("environment")}</legend>
        <div className="play-options">
          {pitchResourceEnvironmentSchema.options.map((item) => (
            <button
              key={item}
              type="button"
              className="play-option"
              aria-pressed={value.environment === item}
              onClick={() => onChange({ ...value, environment: item })}
            >
              {t(item)}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="play-group">
        <legend>{t("surface")}</legend>
        <div className="play-options">
          {pitchResourceSurfaceTypeSchema.options.map((item) => (
            <button
              key={item}
              type="button"
              className="play-option"
              aria-pressed={value.surfaceType === item}
              onClick={() => onChange({ ...value, surfaceType: item })}
            >
              {t(item)}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="play-group">
        <legend>{t("formats")}</legend>
        <div className="play-options">
          {FOOTBALL_FORMATS.map((item) => (
            <button
              key={item}
              type="button"
              className="play-option"
              aria-pressed={value.formats.includes(item)}
              onClick={() =>
                onChange({ ...value, formats: toggle(value.formats, item) })
              }
            >
              {footballFormatLabel(item)}
            </button>
          ))}
        </div>
        {!value.formats.length ? (
          <p className="play-hint">{t("selectOneFormat")}</p>
        ) : null}
      </fieldset>
      <fieldset className="play-group">
        <legend>{t("facilities")}</legend>
        <div className="play-options">
          {pitchListingFacilitySchema.options.map((item) => (
            <button
              key={item}
              type="button"
              className="play-option"
              aria-pressed={value.facilities.includes(item)}
              onClick={() =>
                onChange({
                  ...value,
                  facilities: toggle(value.facilities, item),
                })
              }
            >
              {t(item)}
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
