import { useRef, useState, type TouchEvent } from "react";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import "./place-gallery.css";
import type { PlacesText } from "./use-places-text";

export function PlaceGallery({
  place,
  translateLabel,
}: {
  readonly place: PublicPlaceSummary;
  readonly translateLabel?: PlacesText;
}) {
  const source = place.images.length
    ? place.images.map((image) => image.imageUrl)
    : place.imageUrl
      ? [place.imageUrl]
      : [];
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);
  if (!source.length) return null;

  const active = Math.min(activeIndex, source.length - 1);
  const showControls = source.length > 1;

  function previous() {
    setActiveIndex((index) => (index - 1 + source.length) % source.length);
  }

  function next() {
    setActiveIndex((index) => (index + 1) % source.length);
  }

  function startSwipe(event: TouchEvent<HTMLDivElement>) {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  }

  function endSwipe(event: TouchEvent<HTMLDivElement>) {
    const startX = touchStartX.current;
    const endX = event.changedTouches[0]?.clientX;
    touchStartX.current = null;
    if (startX === null || endX === undefined) return;
    const distance = endX - startX;
    if (Math.abs(distance) < 40) return;
    if (distance > 0) previous();
    else next();
  }

  return (
    <section
      className="place-gallery"
      aria-label={translateLabel?.("photos", { name: place.name }) ?? `${place.name} photos`}
    >
      <div className="place-gallery__frame" onTouchStart={startSwipe} onTouchEnd={endSwipe}>
        <img
          src={source[active]}
          alt={
            translateLabel?.("photo", { name: place.name, number: active + 1 }) ??
            `${place.name} photo ${active + 1}`
          }
        />
        {showControls ? (
          <>
            <button
              className="place-gallery__arrow place-gallery__arrow--previous"
              type="button"
              aria-label={translateLabel?.("previousPhoto") ?? "Previous photo"}
              onClick={previous}
            >
              ‹
            </button>
            <button
              className="place-gallery__arrow place-gallery__arrow--next"
              type="button"
              aria-label={translateLabel?.("nextPhoto") ?? "Next photo"}
              onClick={next}
            >
              ›
            </button>
          </>
        ) : null}
      </div>
      {showControls ? (
        <div
          className="place-gallery__dots"
          aria-label={translateLabel?.("choosePhoto") ?? "Choose Place photo"}
        >
          {source.map((imageUrl, index) => (
            <button
              type="button"
              key={`${imageUrl}-${index}`}
              className={index === active ? "is-active" : ""}
              aria-label={
                translateLabel?.("showPhoto", { number: index + 1 }) ?? `Show photo ${index + 1}`
              }
              aria-current={index === active ? "true" : undefined}
              onClick={() => setActiveIndex(index)}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
