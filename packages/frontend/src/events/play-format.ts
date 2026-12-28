import { footballFormatLabel, footballFormatSchema } from "@hooma/contracts";

/** A stored football format as numbers, "5 v 5"; anything else is shown as it is. */
export function formatName(value: string) {
  const format = footballFormatSchema.safeParse(value);
  return format.success ? footballFormatLabel(format.data) : value;
}
