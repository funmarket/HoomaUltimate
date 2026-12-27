import { Suspense } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { ARENA_RULE_SET_IDS } from "@hooma/contracts/arena";
import { arenaPath } from "./arena-path";

/** Battles: the challenges, and the types two athletes can agree on. */
export function BattlesFrame() {
  return (
    <div className="arena-canvas arena-battles">
      <nav className="arena-chips" aria-label="Battles">
        <NavLink to={arenaPath.challenges()}>Challenges</NavLink>
        <NavLink to={arenaPath.catalogue()}>{ARENA_RULE_SET_IDS.length} types</NavLink>
      </nav>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <Outlet />
      </Suspense>
    </div>
  );
}
