import { useState, type FormEvent } from "react";
import {
  ARENA_HIGHLIGHT_TITLE_MAX,
  isHighlightLink,
  type ArenaOwnPassport,
} from "@hooma/contracts/arena-passport";
import { useHoomaFrontend } from "../../context";
import { PlayFlowDialog } from "../../events/PlayFlowDialog";
import { PlayStep, PlayStepFlow } from "../../events/PlayStepFlow";
import { pictureProblem, type ArenaPassportApi } from "./arena-passport-api";
import "../arena-form.css";

/** A video on another site, with its title and a cover picture. */
export function HighlightForm({
  api,
  onClose,
  onSaved,
}: {
  readonly api: ArenaPassportApi;
  readonly onClose: () => void;
  readonly onSaved: (own: ArenaOwnPassport) => void;
}) {
  const { protectedError } = useHoomaFrontend();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const link = String(data.get("link")).trim();
    const cover = data.get("cover") as File;
    const problem = isHighlightLink(link)
      ? pictureProblem(cover)
      : "Use a full https link from YouTube, Instagram, TikTok or Facebook.";
    setError(problem ?? "");
    if (problem) return;
    setPending(true);
    try {
      onSaved(await api.addHighlight(String(data.get("title")).trim(), link, cover));
    } catch (reason) {
      setError(protectedError(reason, "Unable to add this video"));
      setPending(false);
    }
  }

  return (
    <PlayFlowDialog open tone="passport" label="Add a video" onClose={onClose}>
      <form className="arena-form" onSubmit={(event) => void save(event)}>
        <PlayStepFlow
          overlay
          onExit={onClose}
          alert={error || null}
          publish={{ label: pending ? "Adding…" : "Add video", pending }}
        >
          <PlayStep id="video" title="Add a video">
            <label className="play-field">
              <span>Title</span>
              <input
                className="play-input"
                name="title"
                required
                maxLength={ARENA_HIGHLIGHT_TITLE_MAX}
                dir="auto"
              />
            </label>
            <label className="play-field">
              <span>Link</span>
              <input
                className="play-input"
                name="link"
                type="url"
                required
                maxLength={500}
                placeholder="https://"
              />
              <small className="play-hint">YouTube, Instagram, TikTok or Facebook</small>
            </label>
            <label className="play-field">
              <span>Cover picture</span>
              <input
                className="play-input"
                name="cover"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                required
              />
            </label>
          </PlayStep>
        </PlayStepFlow>
      </form>
    </PlayFlowDialog>
  );
}
