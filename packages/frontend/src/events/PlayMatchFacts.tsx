import type { PublicEvent } from "@hooma/contracts/events";
import { footballFormatLabel, footballFormatSchema } from "@hooma/contracts";
import { currencyMinorUnitExponent } from "@hooma/contracts/money";
import { useHoomaTranslation } from "@hooma/ui";
import type { ReactNode } from "react";
import { HoomaIcon, LevelIcon, PitchIcon, RepeatIcon, ShirtIcon, TicketIcon } from "./PlayIcons";

function pretty(value: string | null | undefined): string {
  return value
    ? value
        .replaceAll("_", " ")
        .toLowerCase()
        .replace(/(^|\s)\S/g, (letter) => letter.toUpperCase())
    : "—";
}

function formatName(value: string | null | undefined): string {
  const format = footballFormatSchema.safeParse(value);
  return format.success ? footballFormatLabel(format.data) : pretty(value);
}

function Fact({
  icon,
  label,
  children,
}: {
  readonly icon: ReactNode;
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div>
      {icon}
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function PlayMatchFacts({ event }: { readonly event: PublicEvent }) {
  const { t, language } = useHoomaTranslation("play");
  const play = event.playDetails;
  const cost = play?.pitchContribution;

  function costLabel(contribution: NonNullable<typeof cost>): string {
    if (contribution.kind === "FREE") return t("pitchContributionFree");
    if (!contribution.amountMinor || !contribution.currency) return t("pitchContributionTbd");
    return t("pitchContributionPerPlayer", {
      amount: new Intl.NumberFormat(language, {
        style: "currency",
        currency: contribution.currency,
      }).format(contribution.amountMinor / 10 ** currencyMinorUnitExponent[contribution.currency]),
    });
  }

  return (
    <dl className="play-facts" aria-label={t("matchFacts")}>
      <Fact icon={<ShirtIcon />} label={t("format")}>
        <bdi dir="ltr">{formatName(play?.format)}</bdi>
      </Fact>
      {play?.pitchSurface ? (
        <Fact icon={<PitchIcon />} label={t("pitchSurface")}>
          {t(`pitchSurface_${play.pitchSurface}`)}
        </Fact>
      ) : (
        <Fact icon={<PitchIcon />} label={t("pitchType")}>
          {pretty(play?.pitchType)}
        </Fact>
      )}
      <Fact icon={<LevelIcon />} label={t("level")}>
        {pretty(play?.skillLevel)}
      </Fact>
      <Fact icon={<HoomaIcon />} label={t("community")}>
        {event.community?.name || "—"}
      </Fact>
      {play?.displayFrequency ? (
        <Fact icon={<RepeatIcon />} label={t("playMatchFrequency")}>
          {t(`playFrequency_${play.displayFrequency}`)}
        </Fact>
      ) : null}
      {cost ? (
        <Fact icon={<TicketIcon />} label={t("pitchContribution")}>
          {costLabel(cost)}
        </Fact>
      ) : null}
    </dl>
  );
}
