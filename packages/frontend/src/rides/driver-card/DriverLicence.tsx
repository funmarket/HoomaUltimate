import type { RideDriverCard } from "@hooma/contracts/rides";
import { CarIcon, PeopleIcon, ShieldIcon, WheelIcon } from "./LicenceIcons";

/** The car photo printed on the card: the front, or another side when there is no front. */
export function licenceCar(card: RideDriverCard) {
  const cars = card.displayPhotos.filter((photo) => photo.slot !== "FACE");
  return cars.find((photo) => photo.slot === "FRONT") ?? cars[0];
}

/** The HOOMA Driver Card itself. Anything unknown is shown as unknown. */
export function DriverLicence({
  card,
  titleId,
}: {
  readonly card: RideDriverCard;
  readonly titleId: string;
}) {
  const face = card.displayPhotos.find((photo) => photo.slot === "FACE");
  const car = licenceCar(card);
  const known = card.vehicle.source !== "UNAVAILABLE";
  const model = known
    ? [[card.vehicle.make, card.vehicle.model].filter(Boolean).join(" "), card.vehicle.year]
        .filter(Boolean)
        .join(" · ")
    : "Vehicle details unavailable";
  const { completedRides, confirmedReturningPassengers, completionRate } = card.statistics;
  const stats = [
    { Icon: WheelIcon, value: completedRides, label: "Completed rides" },
    { Icon: PeopleIcon, value: confirmedReturningPassengers, label: "Returning passengers" },
    {
      Icon: ShieldIcon,
      value: completionRate === null ? null : `${completionRate}%`,
      label: "Completion rate",
    },
  ];
  return (
    <article className="driver-licence">
      <div className="driver-licence__paper">
        <header className="driver-licence__head">
          <span className="driver-licence__brand">
            HOOMA
            <svg viewBox="0 0 120 14" aria-hidden="true" focusable="false">
              <path d="M2 11C30 2 74 1 118 4C78 4 40 7 2 13Z" />
            </svg>
          </span>
          <span className="driver-licence__kind">
            DRIVER CARD
            <span className="driver-licence__tab">
              <CarIcon />
            </span>
          </span>
        </header>
        <div className="driver-licence__identity">
          {face ? (
            <img className="driver-licence__face" src={face.url} alt="Driver's photo" />
          ) : (
            <span className="driver-licence__face" aria-hidden="true" />
          )}
          <div className="driver-licence__person">
            <h2 id={titleId}>{card.driver.displayName}</h2>
            {card.verifiedDriver ? (
              <span className="driver-licence__verified">
                <i aria-hidden="true">✓</i> Verified Driver
              </span>
            ) : null}
            <span className="driver-licence__member">HOOMA Member</span>
            <span className="driver-licence__handle">@{card.driver.username}</span>
          </div>
          {car ? <img className="driver-licence__car" src={car.url} alt="Driver's car" /> : null}
        </div>
        <div className="driver-licence__record">
          {stats.map(({ Icon, value, label }) => (
            <div key={label} className="driver-licence__stat">
              <Icon />
              <strong>{value ?? "—"}</strong>
              <span>{label}</span>
            </div>
          ))}
          <div className="driver-licence__vehicle">
            <span>Vehicle</span>
            <b>{model}</b>
            {known && card.vehicle.color ? <span>{card.vehicle.color}</span> : null}
            {card.registrationPlate ? (
              <span className="driver-licence__plate">{card.registrationPlate}</span>
            ) : null}
          </div>
        </div>
        <p className="driver-licence__foot">HOOMA MEMBER CARD • NOT A DRIVING LICENSE</p>
      </div>
    </article>
  );
}
