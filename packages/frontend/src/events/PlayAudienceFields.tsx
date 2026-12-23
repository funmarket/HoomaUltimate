import type { MeResponse, PlayEventVisibility } from "@hooma/contracts";
import { useHoomaTranslation } from "@hooma/ui";
import { useState } from "react";
import { PlayChoices } from "./PlayChoices";
import { PlayReconfirmationField } from "./PlayReconfirmationField";
import { PlayShareWithField } from "./PlayShareWithField";
import { PlaySwitch } from "./PlaySwitch";
import { PlayVisibilityField } from "./PlayVisibilityField";

/** Who may join, where the game is shared, and what it is called. */
export function PlayAudienceFields({
  me,
  prefill,
  reconfirm,
}: {
  readonly me: MeResponse | null;
  readonly prefill: {
    readonly visibility: string;
    readonly communityId: string;
    readonly title: string;
    readonly description: string;
  };
  readonly reconfirm: boolean;
}) {
  const { t } = useHoomaTranslation("play");
  const initial = prefill.visibility === "PRIVATE" ? "PRIVATE" : "OPEN";
  const [visibility, setVisibility] = useState<PlayEventVisibility>(initial);
  const [community, setCommunity] = useState<string>();
  const communities =
    me?.communities.filter(({ role }) => role === "FOUNDER" || role === "COACH") ?? [];
  const optional = <small>({t("optional")})</small>;
  return (
    <>
      <PlayVisibilityField defaultValue={initial} onVisibilityChange={setVisibility} />
      {visibility === "OPEN" ? (
        <>
          <PlayShareWithField enabled={Boolean(me)} />
          <PlaySwitch name="shareToHomeNow" label={t("homeNowShare")} />
        </>
      ) : null}
      <PlayReconfirmationField compact defaultChecked={reconfirm} />
      {communities.length ? (
        <PlayChoices
          legend={t("hoomaCommunity")}
          name="communityId"
          layout="rail"
          value={
            community ??
            (communities.some(({ id }) => id === prefill.communityId) ? prefill.communityId : "")
          }
          onChange={setCommunity}
          options={[
            { value: "", label: t("noCommunity") },
            ...communities.map(({ id, name }) => ({ value: id, label: name })),
          ]}
        />
      ) : null}
      <label className="play-field">
        <span>
          {t("gameTitle")} {optional}
        </span>
        <input className="play-input" name="title" maxLength={220} defaultValue={prefill.title} />
      </label>
      <label className="play-field play-field--fill">
        <span>
          {t("description")} {optional}
        </span>
        <textarea
          className="play-input"
          name="description"
          placeholder={t("descriptionHint")}
          defaultValue={prefill.description}
        />
      </label>
    </>
  );
}
