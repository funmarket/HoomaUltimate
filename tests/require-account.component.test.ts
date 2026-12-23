import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("a visitor opening a create form is asked for an account and brought back to it", async () => {
  const { window } = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });
  for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node"] as const)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (window as unknown as Record<string, unknown>)[key],
    });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { configurable: true, value: React });
  const { cleanup, render, waitFor } = await import("@testing-library/react");
  const { MemoryRouter, Route, Routes, useLocation } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("@hooma/frontend/shell");
  const { AccountProvider } = await import("../apps/web/src/account/AccountProvider.tsx");
  const { RequireAccount } = await import("../apps/web/src/account/RequireAccount.tsx");
  const h = React.createElement;
  const Register = () => h("p", null, `REGISTER ${useLocation().search}`);

  for (const signedIn of [false, true]) {
    globalThis.fetch = async (input) =>
      Response.json(
        String(input).includes("/auth/session") && signedIn
          ? { id: "u1", platformRoles: [], communities: [], presentation: {} }
          : null,
      );
    const { container } = render(
      h(
        HoomaFrontendProvider,
        {
          transport: {
            baseUrl: "http://localhost",
            authenticationHref: (to: string) => `/register?returnTo=${encodeURIComponent(to)}`,
          },
        } as never,
        h(
          AccountProvider,
          null,
          h(
            MemoryRouter,
            { initialEntries: ["/rides/request?eventId=e1"] },
            h(
              Routes,
              null,
              h(
                Route,
                { element: h(RequireAccount) },
                h(Route, { path: "/rides/request", element: h("p", null, "FORM") }),
              ),
              h(Route, { path: "/register", element: h(Register) }),
            ),
          ),
        ),
      ),
    );
    await waitFor(() =>
      assert.equal(
        container.textContent,
        signedIn ? "FORM" : `REGISTER ?returnTo=${encodeURIComponent("/rides/request?eventId=e1")}`,
      ),
    );
    cleanup();
  }
});
