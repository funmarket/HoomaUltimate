import { useState, type FormEvent } from "react";
import type { ArenaOwnStream } from "@hooma/contracts/arena-live";
import { ARENA_ADULT_AGE } from "@hooma/contracts/arena-passport";
import { StreamPlayer } from "./StreamPlayer";

/** The athlete's own part of the page: paste the link, check the picture, say when live. */
export function StreamLinkForm({
  own,
  busy,
  onSave,
  onLive,
  onRemove,
}: {
  readonly own: ArenaOwnStream;
  readonly busy: boolean;
  readonly onSave: (link: string) => void;
  readonly onLive: () => void;
  readonly onRemove: () => void;
}) {
  const [link, setLink] = useState("");
  const { stream } = own;
  function save(event: FormEvent) {
    event.preventDefault();
    if (link.trim()) onSave(link.trim());
  }
  return (
    <section className="arena-live__mine" aria-label="Your stream">
      {stream?.liveAt ? <p role="status">You are live.</p> : null}
      {stream ? null : (
        <ol>
          <li>
            Start your live in{" "}
            <a href="https://www.youtube.com/" target="_blank" rel="noreferrer">
              YouTube
            </a>{" "}
            or{" "}
            <a href="https://www.twitch.tv/" target="_blank" rel="noreferrer">
              Twitch
            </a>
            .
          </li>
          <li>Copy its share link and paste it here.</li>
        </ol>
      )}
      <form onSubmit={save}>
        <label>
          <span>Your live link</span>
          <input
            type="url"
            inputMode="url"
            autoComplete="off"
            value={link}
            maxLength={300}
            onChange={(event) => setLink(event.target.value)}
          />
        </label>
        <button
          type="submit"
          className="hooma-touch-action hooma-touch-action--primary"
          disabled={busy || !link.trim()}
        >
          {stream ? "Change link" : "Save link"}
        </button>
      </form>
      {stream && !stream.liveAt ? (
        <>
          <StreamPlayer key={stream.ref} link={stream} who="your preview" />
          <button type="button" className="hooma-solid-action" disabled={busy} onClick={onLive}>
            I'm live
          </button>
        </>
      ) : null}
      {stream ? (
        <button type="button" className="hooma-touch-action" disabled={busy} onClick={onRemove}>
          Remove my link
        </button>
      ) : null}
      <p className="muted">{ARENA_ADULT_AGE}+ only. For athletes who train.</p>
    </section>
  );
}
