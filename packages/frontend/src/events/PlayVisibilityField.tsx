import "./play-form.css";
import { useHoomaTranslation } from "@hooma/ui";
import type { PlayEventVisibility } from "@hooma/contracts";
import { GlobeIcon, LockIcon } from "./PlayIcons";
import "./play-visibility.css";

export function PlayVisibilityField({
  defaultValue = "OPEN",
  disabled = false,
  onVisibilityChange,
}: {
  readonly defaultValue?: PlayEventVisibility;
  readonly disabled?: boolean;
  readonly onVisibilityChange?: (visibility: PlayEventVisibility) => void;
}) {
  const { t } = useHoomaTranslation("play");
  return (
    <fieldset className="play-group" disabled={disabled}>
      <legend>{t("matchVisibility")}</legend>
      <div className="play-options play-visibility">
        {(
          [
            ["OPEN", <GlobeIcon />, "public"],
            ["PRIVATE", <LockIcon />, "private"],
          ] as const
        ).map(([value, icon, key]) => (
          <label key={value} className="play-option">
            <input
              type="radio"
              name="visibility"
              value={value}
              defaultChecked={defaultValue === value}
              onChange={() => onVisibilityChange?.(value)}
            />
            {icon}
            <span>{t(key)}</span>
            <small>{t(`${key}Short`)}</small>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
