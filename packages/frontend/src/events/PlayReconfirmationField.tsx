import { useHoomaTranslation } from "@hooma/ui";
import { PlaySwitch } from "./PlaySwitch";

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
    <PlaySwitch
      name="reconfirmation"
      label={t("askReconfirm")}
      help={compact ? `(${t("reconfirmShort")})` : t("reconfirmHelp")}
      defaultChecked={defaultChecked}
      disabled={disabled}
    />
  );
}
