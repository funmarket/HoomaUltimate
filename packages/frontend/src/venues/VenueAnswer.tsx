import { Check, ChevronRight, CircleDot } from "lucide-react";
import type { ReactNode } from "react";

/** The approved Venues prototype's touch answer row; no duplicate form state. */
export function VenueAnswer({
  children,
  icon,
  selected,
  onClick,
  disabled,
  description,
  navigate,
}: {
  readonly children: ReactNode;
  readonly icon?: ReactNode;
  readonly selected?: boolean;
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly description?: ReactNode;
  readonly navigate?: boolean;
}) {
  return (
    <button
      type="button"
      className={navigate ? "venues-choice" : "venues-answer"}
      aria-pressed={selected}
      onClick={onClick}
      disabled={disabled}
    >
      {!navigate || icon ? (
        <span className="venues-answer__icon">
          {icon ?? (selected ? <Check size={22} /> : <CircleDot size={22} />)}
        </span>
      ) : null}
      <span className="venues-answer__copy">
        {children}
        {description ? <small>{description}</small> : null}
      </span>
      {navigate ? (
        <ChevronRight size={18} aria-hidden="true" />
      ) : selected && icon ? (
        <Check size={20} aria-hidden="true" />
      ) : null}
    </button>
  );
}
