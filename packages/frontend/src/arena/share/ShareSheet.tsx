import { useRef, useState } from "react";
import type { Shared } from "../arena-context";
import { ArenaSheet } from "../ArenaSheet";
import { savePicture, sharePicture } from "./share-picture";
import "../arena-parts.css";
import "./share.css";

const PLACES: readonly (readonly [string, (url: string, message: string) => string])[] = [
  ["WhatsApp", (url, message) => `https://wa.me/?text=${message}%20${url}`],
  ["Facebook", (url) => `https://www.facebook.com/sharer/sharer.php?u=${url}`],
  ["X", (url, message) => `https://twitter.com/intent/tweet?text=${message}&url=${url}`],
  ["Telegram", (url, message) => `https://t.me/share/url?url=${url}&text=${message}`],
];

/** Sharing, everywhere the same: the picture, the link, and every way out. */
export function ShareSheet({
  what,
  onClose,
}: {
  readonly what: Shared;
  readonly onClose: () => void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState("");
  const url = `${window.location.origin}${what.path}`;
  const [link, message] = [encodeURIComponent(url), encodeURIComponent(what.message)];

  function attempt(act: () => Promise<unknown>, done: string) {
    setSaid("");
    void act().then(
      () => setSaid(done),
      (reason) => {
        // Closing the phone's own share list is not a failure.
        if ((reason as { name?: string }).name !== "AbortError")
          setSaid("That did not work here. Copy the link instead.");
      },
    );
  }

  return (
    <ArenaSheet title={what.heading ?? "Share"} onClose={onClose}>
      <div ref={card}>{what.card}</div>
      <p className="arena-note">{what.note ?? "The picture and the link go together."}</p>
      <div className="arena-share">
        {PLACES.map(([name, address]) => (
          <a
            key={name}
            className="arena-quiet"
            href={address(link, message)}
            target="_blank"
            rel="noreferrer"
          >
            {name}
          </a>
        ))}
        {what.noPicture ? null : (
          <button
            type="button"
            className="arena-quiet"
            onClick={() => attempt(() => savePicture(card.current!), "Picture saved.")}
          >
            Save picture
          </button>
        )}
        <button
          type="button"
          className="arena-quiet"
          onClick={() => attempt(async () => navigator.clipboard.writeText(url), "Link copied.")}
        >
          Copy link
        </button>
      </div>
      <div className="arena-actions">
        <button
          type="button"
          className="arena-cta"
          data-tone="blue"
          onClick={() =>
            attempt(
              () =>
                what.noPicture
                  ? navigator.share({ text: what.message, url })
                  : sharePicture(card.current!, what.message, url),
              "",
            )
          }
        >
          MORE APPS
        </button>
      </div>
      <p className="arena-note" role="status">
        {said}
      </p>
    </ArenaSheet>
  );
}
