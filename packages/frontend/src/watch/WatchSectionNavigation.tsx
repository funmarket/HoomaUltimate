import "./watch-section-actions.css";
import { CalendarIcon, CalendarPlusIcon, PinIcon } from "../ui/HoomaIcons";

export type WatchSectionDestination = "events" | "spots";

function destinationClass(active: boolean): string {
  return active ? "watch-section-action is-active" : "watch-section-action";
}

export function WatchSectionNavigation({
  active,
  translateLabel,
  createEventHref = "/events/new?type=WATCH&kind=MATCH",
}: {
  readonly translateLabel?: (
    key: "destinations" | "actions" | "events" | "spots" | "createEvent" | "addPlace",
  ) => string;
  readonly active: WatchSectionDestination;
  readonly createEventHref?: string;
}) {
  return (
    <>
      <nav
        className="watch-section-actions"
        aria-label={translateLabel?.("destinations") ?? "Watch destinations"}
      >
        <a
          className={destinationClass(active === "events")}
          href="/watch"
          aria-current={active === "events" ? "page" : undefined}
        >
          <CalendarIcon size={28} className="watch-section-action__icon" />
          <span>{translateLabel?.("events") ?? "Events"}</span>
        </a>
        <a
          className={destinationClass(active === "spots")}
          href="/places"
          aria-current={active === "spots" ? "page" : undefined}
        >
          <PinIcon size={28} className="watch-section-action__icon" />
          <span>{translateLabel?.("spots") ?? "Spots"}</span>
        </a>
      </nav>

      <div
        className="watch-section-utilities"
        role="group"
        aria-label={translateLabel?.("actions") ?? "Watch actions"}
      >
        <a className="watch-section-action watch-section-action--utility" href={createEventHref}>
          <CalendarPlusIcon size={22} className="watch-section-action__icon" />
          <span>{translateLabel?.("createEvent") ?? "Create Event"}</span>
        </a>
        <a className="watch-section-action watch-section-action--utility" href="/places/new">
          <PinIcon size={22} className="watch-section-action__icon" />
          <span>{translateLabel?.("addPlace") ?? "Add a Place"}</span>
        </a>
      </div>
    </>
  );
}
