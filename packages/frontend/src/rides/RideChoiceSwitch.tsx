export type RideChoiceOption = {
  readonly id: string;
  readonly title: string;
  readonly detail?: string;
  /** Present when the choice navigates to another existing Ride form; absent for in-form modes. */
  readonly href?: string;
};

/**
 * Compact two-choice switch shared by Drive shortcuts. Links move between existing Ride forms;
 * buttons change the mode of the current form. It adds no page, route or state of its own.
 */
export function RideChoiceSwitch({
  label,
  options,
  selectedId,
  onSelect,
}: {
  readonly label: string;
  readonly options: readonly RideChoiceOption[];
  readonly selectedId: string;
  readonly onSelect?: (id: string) => void;
}) {
  return (
    <nav className="ride-segmented" aria-label={label}>
      {options.map((option) => {
        const selected = option.id === selectedId;
        const body = (
          <>
            <strong>{option.title}</strong>
            {option.detail ? <span>{option.detail}</span> : null}
          </>
        );
        return option.href ? (
          <a
            key={option.id}
            className="ride-segmented__option"
            href={option.href}
            aria-current={selected ? "true" : undefined}
          >
            {body}
          </a>
        ) : (
          <button
            key={option.id}
            type="button"
            className="ride-segmented__option"
            aria-pressed={selected}
            onClick={() => onSelect?.(option.id)}
          >
            {body}
          </button>
        );
      })}
    </nav>
  );
}
