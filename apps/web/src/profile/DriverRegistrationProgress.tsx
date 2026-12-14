import { RIDE_DRIVER_REGISTRATION_SLOTS } from "@hooma/contracts/rides";

const steps = ["Vehicle details", "Add photos", "Create card"] as const;

export function DriverRegistrationProgress({
  savedPhotos,
  readyVehicle,
  complete,
}: {
  savedPhotos: number;
  readyVehicle: boolean;
  complete: boolean;
}) {
  const current = !readyVehicle ? 0 : savedPhotos < RIDE_DRIVER_REGISTRATION_SLOTS.length ? 1 : 2;
  return (
    <section className="driver-registration__progress" aria-label="Registration progress">
      <p role="status">
        {complete ? "All three steps complete" : `Step ${current + 1} of 3: ${steps[current]}`}
      </p>
      <ol>
        {steps.map((step, index) => (
          <li
            key={step}
            aria-current={!complete && index === current ? "step" : undefined}
            data-done={complete || index < current || undefined}
          >
            <span aria-hidden="true">{complete || index < current ? "✓" : index + 1}</span>
            {step}
          </li>
        ))}
      </ol>
    </section>
  );
}
