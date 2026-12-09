import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css"))
      return { format: "module", source: "export default {};", shortCircuit: true };
    return nextLoad(url, context);
  },
});

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
const member = {
  id: "member-a",
  presentation: { username: "member_a", displayName: "Member A", photoUrl: null, bio: null },
  transports: ["web"],
  platformRoles: [],
  managerCapabilities: [],
  communities: [],
};

test("a failed sign out keeps the account signed in, says so, and can be retried", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { AccountProvider } = await import("../apps/web/src/account/AccountProvider");
  const { HoomaShell } = await import("../apps/web/src/app/shell/HoomaShell");

  const original = globalThis.fetch;
  let logouts = 0;
  let sessionReads = 0;
  let signedIn = true;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (url.endsWith("/api/public/v1/auth/session")) {
      sessionReads++;
      return signedIn ? json(member) : json({ error: { message: "none" } }, 401);
    }
    if (url.includes("/teams/managed")) return json([]);
    if (url.includes("/admin/access"))
      return json({ isPlatformOwner: false, managerCapabilities: [] });
    if (url.endsWith("/api/v1/auth/logout")) {
      logouts++;
      if (logouts === 1) return json({ error: { message: "unavailable" } }, 503);
      signedIn = false;
      return json({ ok: true });
    }
    throw new Error(`Unexpected ${url}`);
  };
  const runtime = { initData: "", colorScheme: null, backButton: null, connect: () => () => {} };
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(
          MemoryRouter,
          { initialEntries: ["/profile"] },
          React.createElement(
            AccountProvider,
            null,
            React.createElement(HoomaShell, { runtime }, React.createElement("p", null, "page")),
          ),
        ),
      ),
    );
    const openMenu = async () => {
      fireEvent.click(await view.findByRole("button", { name: /Member A/ }));
      return view.findByRole("button", { name: /Sign out/ });
    };

    fireEvent.click(await openMenu());
    const alert = await view.findByRole("alert");
    assert.match(alert.textContent ?? "", /still signed in/i);
    assert.equal(logouts, 1);
    // The account was not reset: the member is still shown and no sign-out navigation happened.
    assert.ok(view.getByRole("button", { name: /Member A/ }));

    // Retrying succeeds, clears the message and ends the session.
    fireEvent.click(await openMenu());
    await waitFor(() => assert.equal(view.queryByRole("alert"), null));
    await waitFor(() => assert.equal(view.queryByRole("button", { name: /Member A/ }), null));
    assert.equal(logouts, 2);
    assert.ok(sessionReads >= 2);
  } finally {
    cleanup();
    globalThis.fetch = original;
    dom.window.close();
  }
});
