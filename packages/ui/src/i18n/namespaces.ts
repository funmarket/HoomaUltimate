export const INTERFACE_NAMESPACES = [
  "common",
  "home",
  "play",
  "watch",
  "teams",
  "pitch",
  "ride",
  "places",
  "venues",
  "community",
  "athletes",
  "profile",
  "inbox",
] as const;
export type InterfaceNamespace = (typeof INTERFACE_NAMESPACES)[number];
export type InterfaceProductNamespace = Exclude<InterfaceNamespace, "common">;

export function requiredInterfaceNamespaces(
  product: InterfaceProductNamespace | null,
): readonly InterfaceNamespace[] {
  return product ? ["common", product] : ["common"];
}

export interface TranslateOptions {
  /** Used when a line is missing in every catalog (for example data-driven keys). */
  readonly defaultValue?: string;
  readonly [variable: string]: string | number | undefined;
}
