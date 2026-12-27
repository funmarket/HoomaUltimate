import { Heart } from "lucide-react";
import type { ArenaSide } from "@hooma/contracts/arena-vote";

/** One athlete's count and, while voting is open, the button that adds to it. */
export function SupportRow({
  side,
  name,
  count,
  chosen,
  onSupport,
}: {
  readonly side: ArenaSide;
  readonly name: string;
  readonly count: number;
  readonly chosen: boolean;
  /** Missing when this viewer cannot vote now. */
  readonly onSupport: (() => void) | null;
}) {
  return (
    <div className="arena-live__support" data-role={side}>
      <strong>{count === 1 ? "1 vote" : `${count} votes`}</strong>
      {onSupport ? (
        <button
          type="button"
          className={chosen ? "hooma-solid-action" : "hooma-outline-control hooma-action"}
          aria-pressed={chosen}
          onClick={onSupport}
        >
          <Heart aria-hidden="true" size={18} fill={chosen ? "currentColor" : "none"} />
          {chosen ? `You support ${name}` : `Support ${name}`}
        </button>
      ) : null}
    </div>
  );
}
