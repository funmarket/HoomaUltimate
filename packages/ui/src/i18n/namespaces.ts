export const INTERFACE_NAMESPACES = [
  "common",
  "home",
  "play",
  "watch",
  "teams",
  "pitch",
  "ride",
  "places",
  "community",
  "athletes",
  "profile",
  "inbox",
  "maps",
] as const;
export type InterfaceNamespace = (typeof INTERFACE_NAMESPACES)[number];
export type InterfaceProductNamespace = Exclude<InterfaceNamespace, "common">;

export function requiredInterfaceNamespaces(
  product: InterfaceProductNamespace | null,
): readonly InterfaceNamespace[] {
  // "maps" is the shared map-control vocabulary every product's pickers use, so it loads with them.
  return product ? ["common", "maps", product] : ["common", "maps"];
}

export interface TranslateOptions {
  /** Used when a line is missing in every catalog (for example data-driven keys). */
  readonly defaultValue?: string;
  readonly [variable: string]: string | number | undefined;
}
