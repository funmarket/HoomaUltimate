export function PlayReconfirmationField({
  defaultChecked = false,
  disabled = false,
}: {
  readonly defaultChecked?: boolean;
  readonly disabled?: boolean;
}) {
  return (
    <label className="play-reconfirmation-field">
      <input
        type="checkbox"
        name="reconfirmation"
        defaultChecked={defaultChecked}
        disabled={disabled}
      />
      <span>
        <strong>Ask players to reconfirm</strong>
        <small>
          Players get a "Still coming?" prompt 24 hours before kickoff. No answer never cancels a
          spot.
        </small>
      </span>
    </label>
  );
}
