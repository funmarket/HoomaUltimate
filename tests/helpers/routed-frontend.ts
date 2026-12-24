import { createElement, type ComponentProps } from "react";
import { MemoryRouter } from "react-router-dom";
import { HoomaFrontendProvider } from "../../packages/frontend/src/context";

/** The frontend provider inside a router, as the app always mounts it. Import it after the DOM exists. */
export function RoutedFrontendProvider({
  initialEntries,
  ...provider
}: ComponentProps<typeof HoomaFrontendProvider> & { readonly initialEntries?: string[] }) {
  return createElement(
    MemoryRouter,
    initialEntries ? { initialEntries } : null,
    createElement(HoomaFrontendProvider, provider),
  );
}
