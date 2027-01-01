import { useAthletesText } from "./use-athletes-text";
import { Link } from "react-router-dom";

export type AthletesHubDestination = "athletes" | "communities" | "gear-up" | "venues";

function destinationClass(active: boolean): string {
  return active ? "athletes-view-tab is-active" : "athletes-view-tab";
}

export function AthletesHubTabs({ active }: { readonly active: AthletesHubDestination }) {
  const { t } = useAthletesText();
  const venuesLabel = t("venuesAndClasses");
  const lastSpace = venuesLabel.lastIndexOf(" ");
  return (
    <nav className="athletes-view-tabs" aria-label={t("sections")}>
      <Link
        className={destinationClass(active === "athletes")}
        to="/athletes?tab=athletes"
        aria-current={active === "athletes" ? "page" : undefined}
      >
        Athletes
      </Link>
      <Link
        className={destinationClass(active === "venues")}
        to="/athletes/venues"
        aria-current={active === "venues" ? "page" : undefined}
      >
        {lastSpace < 0 ? (
          venuesLabel
        ) : (
          <span className="athletes-view-tab__stack">
            {venuesLabel.slice(0, lastSpace)} <span>{venuesLabel.slice(lastSpace + 1)}</span>
          </span>
        )}
      </Link>
      <Link
        className={destinationClass(active === "communities")}
        to="/athletes?tab=communities"
        aria-current={active === "communities" ? "page" : undefined}
      >
        {t("communities")}
      </Link>
      <Link
        className={destinationClass(active === "gear-up")}
        to="/athletes/gear-up"
        aria-current={active === "gear-up" ? "page" : undefined}
      >
        Gear Up
      </Link>
    </nav>
  );
}
