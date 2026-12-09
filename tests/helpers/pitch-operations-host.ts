import type * as ReactNamespace from "react";
import type { ComponentType, ReactElement } from "react";

type CalendarProps = {
  readonly placeId: string;
  readonly venueTimeZone: string | null;
  readonly resources: readonly unknown[] | null;
  readonly resourcesError: string;
  readonly refreshEpoch: number;
  readonly onBlocksChanged: () => void;
  readonly onPaymentConfirmed: () => void;
};

/**
 * Mounts PitchOwnerCalendar with the production usePitchOwnerOperations hook (the same field
 * list and refresh epochs Manage Pitch provides) so standalone calendar tests keep their
 * network assertions. Must be rendered inside HoomaFrontendProvider.
 */
export async function pitchOperationsHost(
  React: typeof ReactNamespace,
  Calendar: ComponentType<CalendarProps>,
  props: Pick<CalendarProps, "placeId" | "venueTimeZone">,
): Promise<ReactElement> {
  const { useHoomaFrontend } = await import("../../packages/frontend/src/context.tsx");
  const { createPitchApi } = await import("../../packages/frontend/src/pitch/api.ts");
  const { usePitchOwnerOperations } =
    await import("../../packages/frontend/src/pitch/usePitchOwnerOperations.ts");
  function Host() {
    const { transport, protectedError } = useHoomaFrontend();
    const api = React.useMemo(() => createPitchApi(transport), [transport]);
    const operations = usePitchOwnerOperations(api, props.placeId, true, protectedError);
    return React.createElement(Calendar, {
      ...props,
      resources: operations.resources,
      resourcesError: operations.resourcesError,
      refreshEpoch: operations.calendarEpoch,
      onBlocksChanged: operations.blocksChanged,
      onPaymentConfirmed: operations.paymentConfirmed,
    });
  }
  return React.createElement(Host);
}
