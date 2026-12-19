import { useRideText } from "./use-ride-text";
import type { RideContext } from "@hooma/contracts/rides";
import { ActiveRideRow } from "./ActiveRideRow";
import { contextQuery } from "./RideContextSelector";
import { useActiveRides } from "./useActiveRides";

/**
 * The Drive entry above the shortcut grid: one "Where to?" control that opens the existing offer
 * search (the list's destination filters apply there), and the rider's own live accepted Ride when
 * one exists. Both read existing canonical surfaces; neither adds an endpoint or a model.
 */
export function RideGatewayEntry({ context }: { readonly context?: RideContext }) {
  const { t } = useRideText();
  const { rides } = useActiveRides({ poll: false });
  const next = rides[0];
  return (
    <div className="ride-gateway-entry">
      <a
        className="hooma-outline-control ride-where-to"
        href={`/rides/offers${contextQuery(context)}`}
      >
        <span>{t("whereTo")}</span>
      </a>
      {next ? <ActiveRideRow ride={next} /> : null}
    </div>
  );
}
