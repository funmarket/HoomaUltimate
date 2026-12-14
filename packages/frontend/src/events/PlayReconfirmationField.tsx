import { useHoomaTranslation } from "@hooma/ui";
export function PlayReconfirmationField({
  defaultChecked = false,
  disabled = false,
}: {
  readonly defaultChecked?: boolean;
  readonly disabled?: boolean;
}) {
  const { t } = useHoomaTranslation("play");
  return (
    <label className="play-reconfirmation-field">
      <input
        type="checkbox"
        name="reconfirmation"
        defaultChecked={defaultChecked}
        disabled={disabled}
      />
      <span>
        <strong>{t("askReconfirm")}</strong>
        <small>{t("reconfirmHelp")}</small>
      </span>
    </label>
  );
}
