/** The identity-card rail is presentation only; the consuming product owns its actions. */
export function SportingHudRail({ label, className }: { label: string; className: string }) {
  return (
    <div className={className} aria-hidden="true">
      <span>{label}</span>
      <b>///</b>
      <i />
    </div>
  );
}
