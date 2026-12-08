import type * as ReactNamespace from "react";
import type { ComponentType, ReactElement } from "react";

type CalendarProps = {
  readonly placeId: string;
  readonly venueTimeZone: string | null;
  readonly refreshEpoch: number;
  readonly onOperationsChanged: () => void;
};

/** Stands in for PitchManagePage, which owns the single owner-operations refresh epoch. */
export function pitchOperationsHost(
  React: typeof ReactNamespace,
  Calendar: ComponentType<CalendarProps>,
  props: Pick<CalendarProps, "placeId" | "venueTimeZone">,
): ReactElement {
  function Host() {
    const [epoch, setEpoch] = React.useState(0);
    const bump = React.useCallback(() => setEpoch((value) => value + 1), []);
    return React.createElement(Calendar, {
      ...props,
      refreshEpoch: epoch,
      onOperationsChanged: bump,
    });
  }
  return React.createElement(Host);
}
