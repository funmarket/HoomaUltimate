const STEPS = ["Choose time", "Account", "Confirm"] as const;

export function PitchReservationProgress({ step }: { readonly step: (typeof STEPS)[number] }) {
  const active = STEPS.indexOf(step);
  return (
    <ol className="pitch-reservation-progress" aria-label="Reservation steps">
      {STEPS.map((label, index) => (
        <li
          key={label}
          aria-current={label === step ? "step" : undefined}
          data-complete={index < active || undefined}
        >
          {label}
        </li>
      ))}
    </ol>
  );
}
