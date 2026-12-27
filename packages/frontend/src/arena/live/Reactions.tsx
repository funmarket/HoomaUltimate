import { useState } from "react";
import type { HoomaGPreset } from "@hooma/contracts/whistle";
import { HoomaGSay } from "../HoomaGSay";

const OFFERED: readonly HoomaGPreset[] = ["respect", "go", "easy", "goal", "how"];
/** More than this at once would only cover the page. */
const MOST = 6;

/** HOOMA-G cheering along on this screen. It is no vote, and nobody else sees it. */
export function Reactions() {
  const [flying, setFlying] = useState<readonly { id: number; preset: HoomaGPreset }[]>([]);
  return (
    <div className="live-reactions">
      <div role="group" aria-label="Cheer with HOOMA-G">
        {OFFERED.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() =>
              setFlying((now) => [...now, { id: (now.at(-1)?.id ?? 0) + 1, preset }].slice(-MOST))
            }
          >
            <HoomaGSay preset={preset} />
          </button>
        ))}
      </div>
      {flying.map(({ id, preset }) => (
        <span
          key={id}
          className="live-reactions__pop"
          aria-hidden="true"
          onAnimationEnd={() => setFlying((now) => now.filter((one) => one.id !== id))}
        >
          <HoomaGSay preset={preset} />
        </span>
      ))}
    </div>
  );
}
