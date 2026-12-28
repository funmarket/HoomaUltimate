import { Plus, Search } from "lucide-react";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { sports } from "../../athletes/sports";
import "../arena-parts.css";
import "./gladiator-search.css";

/** Above the wall: find one by name, start a challenge with anyone, or pick a sport. */
export function GladiatorSearch({
  typed,
  onType,
  sport,
  onSport,
  signInHref,
  onNew,
}: {
  readonly typed: string;
  readonly onType: (value: string) => void;
  readonly sport: AthletesSport | null;
  readonly onSport: (value: AthletesSport | null) => void;
  /** Set for a guest, who signs in before a challenge. */
  readonly signInHref: string | null;
  readonly onNew: () => void;
}) {
  const plus = { className: "gladiator-search__new", "aria-label": "New challenge" };
  return (
    <>
      <div className="gladiator-search">
        <label className="gladiator-search__field">
          <Search aria-hidden="true" size={22} />
          <input
            type="search"
            dir="auto"
            maxLength={60}
            aria-label="Find a Gladiator"
            placeholder="Find a Gladiator"
            value={typed}
            onChange={(event) => onType(event.target.value)}
          />
        </label>
        {signInHref ? (
          <a {...plus} href={signInHref}>
            <Plus aria-hidden="true" size={22} />
          </a>
        ) : (
          <button {...plus} type="button" onClick={onNew}>
            <Plus aria-hidden="true" size={22} />
          </button>
        )}
      </div>
      <select
        className="arena-select"
        aria-label="Sport"
        value={sport ?? ""}
        onChange={(event) => onSport((event.target.value || null) as AthletesSport | null)}
      >
        <option value="">All sports</option>
        {sports.map((one) => (
          <option key={one.value} value={one.value}>
            {one.label}
          </option>
        ))}
      </select>
    </>
  );
}
