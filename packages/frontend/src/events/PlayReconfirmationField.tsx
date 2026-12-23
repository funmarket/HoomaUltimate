import { useHoomaTranslation } from "@hooma/ui";
export function PlayReconfirmationField({
  defaultChecked = false,
  disabled = false,
  compact = false,
}: {
  readonly defaultChecked?: boolean;
  readonly disabled?: boolean;
  readonly compact?: boolean;
}) {
  const { t } = useHoomaTranslation("play");
  return (
    <label className="play-reconfirmation-field">
      <input
        type="checkbox"
        role="switch"
        name="reconfirmation"
        defaultChecked={defaultChecked}
        disabled={disabled}
      />
      <span>
        <strong>{t("askReconfirm")}</strong>
        <small>{t(compact ? "reconfirmShort" : "reconfirmHelp")}</small>
      </span>
    </label>
  );
}
