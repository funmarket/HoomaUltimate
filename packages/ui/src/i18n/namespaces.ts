export const INTERFACE_NAMESPACES = ["common", "home"] as const;
export type InterfaceNamespace = (typeof INTERFACE_NAMESPACES)[number];

export interface TranslateOptions {
  /** Used when a line is missing in every catalog (for example data-driven keys). */
  readonly defaultValue?: string;
  readonly [variable: string]: string | number | undefined;
}
