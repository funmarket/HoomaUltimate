import type { PlayMatchCreator } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { UserAvatar } from "@hooma/ui/media";
import { useState, type ComponentType, type MouseEvent } from "react";
import { useHoomaFrontend } from "../context";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";

export type CreatorSheetComponent = ComponentType<{
  readonly creator: PlayMatchCreator;
  readonly onClose: () => void;
}>;

/** Who runs this match: their User Card, and a Whistle that opens the conversation directly. */
export function PlayOrganizerStrip({
  creator,
  whistleViewer,
  CreatorCard,
  CreatorWhistle,
}: {
  readonly creator: PlayMatchCreator;
  readonly whistleViewer?: string | undefined;
  readonly CreatorCard?: CreatorSheetComponent | undefined;
  readonly CreatorWhistle?: CreatorSheetComponent | undefined;
}) {
  const { t, language } = useHoomaTranslation("play");
  const { t: commonText } = useHoomaTranslation("common");
  const { transport } = useHoomaFrontend();
  const [sheet, setSheet] = useState<"card" | "whistle" | null>(null);
  const Sheet = sheet === "card" ? CreatorCard : sheet === "whistle" ? CreatorWhistle : undefined;
  const open = (next: "card" | "whistle") => (click: MouseEvent<HTMLButtonElement>) => {
    // The sheet returns focus to the control that opened it.
    click.currentTarget.focus();
    setSheet(next);
  };
  const identity = (
    <>
      <span className="play-organizer__photo">
        <UserAvatar
          src={resolveCanonicalUserPhotoUrl(creator.photoUrl, transport.baseUrl)}
          displayName={creator.displayName}
        />
      </span>
      <span className="play-organizer__copy">
        <span className="play-organizer__role">{t("matchOrganizer")}</span>
        <strong>
          <bdi>{creator.displayName}</bdi>
        </strong>
        <bdi className="play-organizer__username">@{creator.username}</bdi>
        {creator.playGamesOrganized != null ? (
          <small>
            {commonText("playGamesOrganized")}:{" "}
            <bdi>{new Intl.NumberFormat(language).format(creator.playGamesOrganized)}</bdi>
          </small>
        ) : null}
      </span>
    </>
  );

  return (
    <aside className="play-organizer" aria-label={t("matchOrganizer")}>
      {CreatorCard ? (
        <button
          type="button"
          className="play-organizer__identity"
          aria-haspopup="dialog"
          aria-label={t("openUserCard", { name: creator.displayName })}
          onClick={open("card")}
        >
          {identity}
        </button>
      ) : (
        <div className="play-organizer__identity">{identity}</div>
      )}
      {CreatorWhistle && whistleViewer && whistleViewer !== creator.username ? (
        <button
          type="button"
          className="play-organizer__whistle"
          aria-haspopup="dialog"
          onClick={open("whistle")}
        >
          {t("matchOrganizerWhistle")}
        </button>
      ) : null}
      {Sheet ? <Sheet creator={creator} onClose={() => setSheet(null)} /> : null}
    </aside>
  );
}
