import type { FormEvent } from "react";
import { useTeamsText } from "./use-teams-text";

/** The message row under both match conversations. */
export function TeamGameComposer({
  label,
  sendLabel,
  maxLength,
  draft,
  sending,
  onDraft,
  onSubmit,
}: {
  readonly label: string;
  /** Names the conversation for screen readers when "Send" alone would not. */
  readonly sendLabel?: string;
  readonly maxLength: number;
  readonly draft: string;
  readonly sending: boolean;
  readonly onDraft: (value: string) => void;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const t = useTeamsText();
  return (
    <form className="team-game__row" onSubmit={onSubmit}>
      <textarea
        className="team-game__field"
        name="body"
        rows={1}
        maxLength={maxLength}
        aria-label={label}
        placeholder={label}
        value={draft}
        disabled={sending}
        onChange={(event) => onDraft(event.target.value)}
      />
      <button
        type="submit"
        className="hooma-solid-action"
        aria-label={sendLabel}
        disabled={sending || !draft.trim()}
      >
        {sending ? t("challengeSending") : t("gameSend")}
      </button>
    </form>
  );
}
