import { RIDE_DRIVER_REGISTRATION_SLOTS } from "@hooma/contracts/rides";

const steps = ["Add Photos", "Vehicle Details", "Create Card"] as const;

export function DriverRegistrationProgress({
  savedPhotos,
  readyVehicle,
  complete,
}: {
  savedPhotos: number;
  readyVehicle: boolean;
  complete: boolean;
}) {
  const totalPhotos = RIDE_DRIVER_REGISTRATION_SLOTS.length;
  const current = savedPhotos < totalPhotos ? 0 : !readyVehicle ? 1 : 2;
  const percent = complete
    ? 100
    : Math.floor(((savedPhotos / totalPhotos + Number(readyVehicle)) * 100) / 3);
  return (
    <section className="driver-registration__progress" aria-label="Registration progress">
      <div className="driver-registration__progress-heading" role="status">
        <p>
          {complete ? (
            "All three steps complete"
          ) : (
            <>
              <strong>Step {current + 1} of 3:</strong> {steps[current]}
            </>
          )}
        </p>
        <span>{percent}% Complete</span>
      </div>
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
