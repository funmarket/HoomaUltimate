/** The one Back glyph. Pages that name their parent put it in a `.hooma-back-link`. */
export function HoomaBackIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M14.5 5.5 8 12l6.5 6.5"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function HoomaBackButton({
  onClick,
  label,
}: {
  readonly onClick: () => void;
  readonly label: string;
}) {
  return (
    <button type="button" className="hooma-back-control" aria-label={label} onClick={onClick}>
      <HoomaBackIcon />
    </button>
  );
}
