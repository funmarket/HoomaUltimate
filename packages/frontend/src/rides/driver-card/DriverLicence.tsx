import type { CSSProperties } from "react";
import type { RideDriverCard } from "@hooma/contracts/rides";
import { CardTab, PeopleIcon, ShieldsIcon, Swoosh, WheelIcon } from "./LicenceIcons";
import { nameSize, oneLineSize } from "./licence-print";

/** The car photo printed on the card: the front, or another side when there is no front. */
export function licenceCar(card: RideDriverCard) {
  const cars = card.displayPhotos.filter((photo) => photo.slot !== "FACE");
  return cars.find((photo) => photo.slot === "FRONT") ?? cars[0];
}

const printSize = (size: number) => ({ "--size": size.toFixed(1) }) as CSSProperties;

/** The HOOMA Driver Card itself. Anything unknown is shown as unknown. */
export function DriverLicence({
  card,
  titleId,
}: {
  readonly card: RideDriverCard;
  readonly titleId: string;
}) {
  const name = card.driver.displayName;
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
      Icon: ShieldsIcon,
      value: completionRate === null ? null : `${completionRate}%`,
      label: "Completion rate",
    },
  ];
  return (
    <article className="driver-licence">
      {/* A printed card reads the same way round in every language. */}
      <div className="driver-licence__paper" dir="ltr">
        <header className="driver-licence__head">
          <span className="driver-licence__brand">
            HOOMA
            <Swoosh />
          </span>
          <span className="driver-licence__kind">
            DRIVER CARD
            <CardTab />
          </span>
        </header>
        <div className="driver-licence__identity">
          {face ? (
            <img className="driver-licence__face" src={face.url} alt="Driver's photo" />
          ) : (
            <span className="driver-licence__face" aria-hidden="true" />
          )}
          <div className="driver-licence__person">
            <h2 id={titleId} dir="auto" style={printSize(nameSize(name))}>
              {name}
            </h2>
            {card.verifiedDriver ? (
              <span className="driver-licence__verified">
                <i aria-hidden="true">✓</i> Verified Driver
              </span>
            ) : null}
            <span className="driver-licence__member">HOOMA Member</span>
            <span className="driver-licence__handle driver-licence__line">
              @{card.driver.username}
            </span>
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
            <span className="driver-licence__line">
              {["Vehicle", known ? card.vehicle.color : null].filter(Boolean).join(" · ")}
            </span>
            <span className="driver-licence__model">{model}</span>
            {card.registrationPlate ? (
              <span
                className="driver-licence__plate"
                style={printSize(oneLineSize(card.registrationPlate, 118, 22))}
              >
                {card.registrationPlate}
              </span>
            ) : null}
          </div>
        </div>
        <p className="driver-licence__foot">HOOMA MEMBER CARD • NOT A DRIVING LICENSE</p>
      </div>
    </article>
  );
}
