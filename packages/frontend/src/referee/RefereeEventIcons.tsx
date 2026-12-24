import type { SVGProps } from "react";
import { YellowCardIcon } from "@hooma/ui/cards";

export type RefereeEventKind = "GOAL" | "FOUL" | "CARD" | "SUB";

export const REFEREE_EVENT_LABEL: Record<RefereeEventKind, string> = {
  GOAL: "Goal",
  FOUL: "Foul",
  CARD: "Card",
  SUB: "Sub",
};

type IconProps = Omit<SVGProps<SVGSVGElement>, "width" | "height"> & { readonly size?: number };

/** One stroke family (2px, round caps) so Goal, Foul and Sub read as a set; the card keeps its real colour. */
function Stroke({ size = 20, children, ...props }: IconProps) {
  return (
    <svg
      {...props}
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export function RefereeEventIcon({ kind, size = 20 }: { kind: RefereeEventKind; size?: number }) {
  if (kind === "CARD") return <YellowCardIcon size={size} />;
  if (kind === "GOAL") {
    return (
      <Stroke size={size}>
        <path d="M12 5v14M5 12h14" />
      </Stroke>
    );
  }
  if (kind === "FOUL") {
    return (
      <Stroke size={size}>
        <path d="M12 5v9" />
        <path d="M12 19h.01" />
      </Stroke>
    );
  }
  return (
    <Stroke size={size}>
      <path d="M5 8h13M14 4l4 4-4 4" />
      <path d="M19 16H6M10 12l-4 4 4 4" />
    </Stroke>
  );
}
