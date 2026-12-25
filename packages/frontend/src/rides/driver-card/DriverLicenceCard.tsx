import type { RideDriverCard } from "@hooma/contracts/rides";

/** What passengers see of a driver: a HOOMA member card. Anything unknown is shown as unknown. */
export function DriverLicenceCard({
  card,
  titleId,
}: {
  readonly card: RideDriverCard;
  readonly titleId: string;
}) {
  const face = card.displayPhotos.find((photo) => photo.slot === "FACE");
  const cars = card.displayPhotos.filter((photo) => photo.slot !== "FACE");
  const car = cars.find((photo) => photo.slot === "FRONT") ?? cars[0];
  const otherSides = cars.filter((photo) => photo !== car);
  const vehicle =
    card.vehicle.source === "UNAVAILABLE"
      ? "Vehicle details unavailable"
      : [card.vehicle.make, card.vehicle.model, card.vehicle.year, card.vehicle.color]
          .filter(Boolean)
          .join(" · ");
  return (
    <>
      <article className="driver-licence">
        <header className="driver-licence__head">
          <span className="driver-licence__brand">HOOMA</span>
          <span className="driver-licence__kind">DRIVER CARD</span>
        </header>
        <div className="driver-licence__identity">
          {face ? (
            <img className="driver-licence__face" src={face.url} alt="face approved display" />
          ) : (
            <span className="driver-licence__face" aria-hidden="true" />
          )}
          <div className="driver-licence__person">
            <h2 id={titleId}>{card.driver.displayName}</h2>
            {card.verifiedDriver ? (
              <span className="driver-licence__verified">✓ Verified Driver</span>
            ) : null}
            <span className="driver-licence__member">HOOMA Member · @{card.driver.username}</span>
            {car ? (
              <img
                className="driver-licence__car"
                src={car.url}
                alt={`${car.slot.toLowerCase()} approved display`}
              />
            ) : null}
          </div>
        </div>
        <div className="driver-licence__stats">
          <div>
            <strong>{card.statistics.completedRides ?? "—"}</strong>
            <span>Completed rides</span>
          </div>
          <div>
            <strong>{card.statistics.confirmedReturningPassengers ?? "—"}</strong>
            <span>Returning passengers</span>
          </div>
          <div>
            <strong>—</strong>
            <span>Completion rate</span>
          </div>
        </div>
        <div className="driver-licence__vehicle">
          <span>{vehicle}</span>
          {card.registrationPlate ? (
            <span className="driver-licence__plate">{card.registrationPlate}</span>
          ) : null}
        </div>
        <p className="driver-licence__foot">HOOMA MEMBER CARD • NOT A DRIVING LICENSE</p>
      </article>
      {otherSides.length ? (
        <div className="driver-licence-sides">
          {otherSides.map((photo) => (
            <img
              key={photo.slot}
              src={photo.url}
              alt={`${photo.slot.toLowerCase()} approved display`}
              loading="lazy"
            />
          ))}
        </div>
      ) : null}
      <p className="muted">
        Ride completion is not a safety confirmation. Historical safety-confirmed ride data is
        unavailable.
      </p>
      {!card.displayPolicyAccepted ? (
        <p className="muted">This driver has not enabled passenger display details.</p>
      ) : null}
      {card.registrationComplete === false ? (
        <p className="muted">Driver registration is incomplete.</p>
      ) : null}
      {!card.displayPhotos.length ? (
        <p className="muted">No App Admin approved display photos are available.</p>
      ) : null}
    </>
  );
}
