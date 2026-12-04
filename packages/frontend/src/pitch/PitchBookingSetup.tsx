import { useEffect, useState } from "react";
import type { PublicPitch } from "@hooma/contracts/pitch";
import type { PitchApi } from "./api";

type Props = {
  readonly api: PitchApi;
  readonly placeId: string;
  readonly locationReady: boolean;
  readonly revision: number;
};

export function PitchBookingSetup({ api, placeId, locationReady, revision }: Props) {
  const [read, setRead] = useState<{
    readonly placeId: string;
    readonly revision: number;
    readonly pitch: PublicPitch | null;
  } | null>(null);
  useEffect(() => {
    let current = true;
    void api.get(placeId).then(
      (pitch) => {
        if (current) setRead({ placeId, revision, pitch });
      },
      () => {
        if (current) setRead({ placeId, revision, pitch: null });
      },
    );
    return () => {
      current = false;
    };
  }, [api, placeId, revision]);

  const result = read?.placeId === placeId && read.revision === revision ? read : null;
  const fields = result?.pitch?.resources ?? [];
  const hours = fields.filter((field) => field.hasOpeningHours).length;
  const prices = fields.filter((field) => field.hasPrice).length;
  const allFields = fields.length > 0;
  const steps = [
    {
      label: "Venue country and time zone",
      href: "#pitch-venue-location-title",
      complete: locationReady,
      detail: locationReady ? "Saved" : "Set the country and time zone",
    },
    {
      label: "Rentable fields",
      href: "#pitch-rentable-fields",
      complete: allFields,
      detail: allFields ? `${fields.length} active` : "Add a field",
    },
    {
      label: "Weekly opening hours",
      href: "#pitch-rentable-fields",
      complete: allFields && hours === fields.length,
      detail: allFields ? `${hours} of ${fields.length} fields configured` : "Add a field first",
    },
    {
      label: "Field pricing",
      href: "#pitch-rentable-fields",
      complete: allFields && prices === fields.length,
      detail: allFields ? `${prices} of ${fields.length} fields configured` : "Add a field first",
    },
  ];
  const inventoryKnown = result?.pitch?.resources !== undefined;
  return (
    <section className="panel pitch-owner-state" aria-labelledby="pitch-booking-setup-title">
      <h3 id="pitch-booking-setup-title">Booking setup</h3>
      {inventoryKnown ? (
        <p className="muted" role="status">
          {steps.filter((step) => step.complete).length} of {steps.length} steps ready
        </p>
      ) : (
        <p className="muted" role="status">
          {result ? "Could not check field setup." : "Checking field setup…"}
        </p>
      )}
      <ol>
        {steps.map((step, index) => (
          <li key={step.label}>
            <a href={step.href}>{step.label}</a>
            {" · "}
            {index === 0 || inventoryKnown ? step.detail : "Not checked"}
          </li>
        ))}
      </ol>
    </section>
  );
}
