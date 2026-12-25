import type { RideDriverCard } from "@hooma/contracts/rides";
import { DriverLicence, licenceCar } from "./DriverLicence";

/** What the passenger of a Ride sees of the driver: the card, the other car sides and its limits. */
export function DriverLicenceCard({
  card,
  titleId,
}: {
  readonly card: RideDriverCard;
  readonly titleId: string;
}) {
  const car = licenceCar(card);
  const otherSides = card.displayPhotos.filter((photo) => photo.slot !== "FACE" && photo !== car);
  return (
    <>
      <DriverLicence card={card} titleId={titleId} />
      {otherSides.length ? (
        <div className="driver-licence-sides">
          {otherSides.map((photo) => (
            <img
              key={photo.slot}
              src={photo.url}
              alt={`${photo.slot.toLowerCase()} side of the car`}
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
        <p className="muted">This driver has not agreed to share Driver Card details yet.</p>
      ) : null}
      {card.registrationComplete === false ? (
        <p className="muted">Driver registration is incomplete.</p>
      ) : null}
    </>
  );
}
