import { useEffect, useMemo, useState } from "react";
import type { PitchCustomerStanding } from "@hooma/contracts/pitch";
import { YellowCardIcon } from "@hooma/ui/cards";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";

function formatEnds(expiresAt: string): string {
  return new Date(expiresAt).toLocaleDateString(undefined, { dateStyle: "medium" });
}

/** Presentational yellow-card notice; `audience` decides whose point of view the copy takes. */
export function PitchYellowCardNotice({
  expiresAt,
  audience,
}: {
  readonly expiresAt: string;
  readonly audience: "CUSTOMER" | "OWNER";
}) {
  return (
    <p className="pitch-yellow-card" role="status">
      <YellowCardIcon className="pitch-yellow-card__icon" size={32} />
      <span className="pitch-yellow-card__text">
        <strong>Previous No Show</strong>
        <span>
          {audience === "CUSTOMER"
            ? `This warning ends on ${formatEnds(expiresAt)} if you do not get another one.`
            : `This customer has a no-show warning until ${formatEnds(expiresAt)}.`}
        </span>
      </span>
    </p>
  );
}

/** The signed-in customer's own warning; renders nothing without an active warning. */
export function PitchStandingNotice() {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [warning, setWarning] = useState<PitchCustomerStanding["noShowWarning"]>(null);
  useEffect(() => {
    let active = true;
    void api
      .getCustomerStanding()
      .then((standing) => {
        if (active) setWarning(standing.noShowWarning);
      })
      .catch(() => {
        if (active) setWarning(null);
      });
    return () => {
      active = false;
    };
  }, [api]);
  return warning ? (
    <PitchYellowCardNotice expiresAt={warning.expiresAt} audience="CUSTOMER" />
  ) : null;
}
