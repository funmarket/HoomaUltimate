import type { ReactNode } from "react";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
import { PitchSheet } from "./PitchSheet";

/** A sheet opened from the public Pitch page; HOOMA Back closes it. */
export function PitchDetailSheet(props: {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  useDismissibleLayer(props.onClose);
  return <PitchSheet {...props} />;
}
