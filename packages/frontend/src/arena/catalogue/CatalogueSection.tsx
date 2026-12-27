import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { ARENA_RULE_SET_IDS } from "@hooma/contracts/arena";
import { arenaPath } from "../arena-path";
import { challengeName, challengeRule } from "../challenges/arena-challenge-text";
import "../arena-list.css";

/** Every challenge two athletes can agree on. */
export function CatalogueSection() {
  return (
    <section aria-labelledby="catalogue-title">
      <h2 className="arena-heading" id="catalogue-title">
        {ARENA_RULE_SET_IDS.length} types
      </h2>
      <ul className="arena-rows">
        {ARENA_RULE_SET_IDS.map((ruleSet) => (
          <li key={ruleSet}>
            <Link to={arenaPath.catalogue(ruleSet)}>
              <span>
                <strong>{challengeName(ruleSet)}</strong>
                <small>{challengeRule(ruleSet)}</small>
              </span>
              <ChevronRight aria-hidden="true" size={20} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
