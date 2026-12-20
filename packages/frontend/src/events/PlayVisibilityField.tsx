import { useHoomaTranslation } from "@hooma/ui";
import type { PlayEventVisibility } from "@hooma/contracts";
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
    <fieldset className="play-visibility" disabled={disabled}>
      <legend>{t("matchVisibility")}</legend>
      <div className="play-visibility__options">
        <label className="play-visibility__option play-visibility__option--public">
          <input
            type="radio"
            name="visibility"
            value="OPEN"
            defaultChecked={defaultValue === "OPEN"}
            onChange={() => onVisibilityChange?.("OPEN")}
          />
          <span className="play-visibility__card">
            <strong>{t("public")}</strong>
            <small>{t("publicHelp")}</small>
          </span>
        </label>
        <label className="play-visibility__option play-visibility__option--private">
          <input
            type="radio"
            name="visibility"
            value="PRIVATE"
            defaultChecked={defaultValue === "PRIVATE"}
            onChange={() => onVisibilityChange?.("PRIVATE")}
          />
          <span className="play-visibility__card">
            <strong>{t("private")}</strong>
            <small>{t("privateHelp")}</small>
          </span>
        </label>
      </div>
    </fieldset>
  );
}
