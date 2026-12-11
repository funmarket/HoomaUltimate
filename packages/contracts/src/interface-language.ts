import { z } from "zod";

/**
 * Interface languages a HOOMA account may save. Mirrors the shared localization module in
 * `@hooma/ui` (the UI package stays independent of contracts); a regression test keeps them equal.
 */
export const INTERFACE_LANGUAGES = ["en", "ar", "fr", "it", "es", "pt-BR", "de"] as const;
export const interfaceLanguageSchema = z.enum(INTERFACE_LANGUAGES);
export type InterfaceLanguage = z.infer<typeof interfaceLanguageSchema>;

export const interfaceLanguageUpdateSchema = z
  .object({ language: interfaceLanguageSchema })
  .strict();
export type InterfaceLanguageUpdateInput = z.infer<typeof interfaceLanguageUpdateSchema>;

export const interfaceLanguageResponseSchema = z
  .object({ language: interfaceLanguageSchema.nullable() })
  .strict();
export type InterfaceLanguageResponse = z.infer<typeof interfaceLanguageResponseSchema>;
