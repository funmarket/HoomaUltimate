import { footballFormatSchema } from "@hooma/contracts";

/** Written format label for the match card; numeric format choices and match titles stay unchanged. */
export function formatName(value: string, t: (key: string) => string) {
  const format = footballFormatSchema.safeParse(value);
  return format.success ? t(`cardFormat_${format.data}`) : value;
}
