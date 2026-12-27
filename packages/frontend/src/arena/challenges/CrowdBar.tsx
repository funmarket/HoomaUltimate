import { useEffect, useState } from "react";
import "./challenge-poster.css";

/** How long the bar takes to reach what the crowd said. */
const GROW_MS = 1600;

/** How the crowd voted, once everyone may know. */
export function CrowdBar({
  left,
  right,
  share,
  grow = false,
}: {
  readonly left: string;
  readonly right: string;
  /** The left athlete's part, of a hundred. */
  readonly share: number;
  /** Starts level and moves to the count. */
  readonly grow?: boolean;
}) {
  const shown = useGrowing(share, grow);
  return (
    <div
      className="crowd-bar"
      role="img"
      aria-label={`${left} ${share}%, ${right} ${100 - share}%`}
    >
      <i style={{ inlineSize: `${shown}%` }} />
      <b>{shown}%</b>
      <b>{100 - shown}%</b>
    </div>
  );
}

function useGrowing(share: number, grow: boolean) {
  const [shown, setShown] = useState(grow ? 50 : share);
  useEffect(() => {
    if (!grow || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setShown(share);
      return;
    }
    const began = Date.now();
    const timer = window.setInterval(() => {
      const part = Math.min(1, (Date.now() - began) / GROW_MS);
      setShown(Math.round(50 + (share - 50) * part));
      if (part === 1) window.clearInterval(timer);
    }, 50);
    return () => window.clearInterval(timer);
  }, [share, grow]);
  return shown;
}
