import { PromptDialog } from "../dialogs/PromptDialog";
import { playText } from "./play-copy";

/** "team" and "game" name what is still to be created; anything else is the message to show. */
export type PlayBlock = {
  readonly reason: "team" | "game" | (string & {});
  readonly about?: "offerSpot" | "inviteTitle";
};

export function PlayBlockedPrompt({
  block,
  onClose,
}: {
  readonly block: PlayBlock;
  readonly onClose: () => void;
}) {
  if (block.reason === "team" || block.reason === "game") {
    const team = block.reason === "team";
    const title = playText(team ? "createTeam" : "createMatch");
    return (
      <PromptDialog
        title={title}
        message={playText(team ? "teamRequired" : "gameRequired")}
        action={{ label: title, to: team ? "/teams/new" : "/events/new" }}
        closeLabel={playText("cancel")}
        onClose={onClose}
      />
    );
  }
  return (
    <PromptDialog
      title={playText(block.about ?? "offerSpot")}
      message={block.reason}
      closeLabel={playText("ok")}
      onClose={onClose}
    />
  );
}
