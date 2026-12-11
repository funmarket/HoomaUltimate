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

test("the User Card Whistle input accepts text, keeps it through a parent re-render and can be closed", async () => {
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
  dom.window.HTMLElement.prototype.scrollTo = () => {};
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const rtl = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { AccountProvider } = await import("../apps/web/src/account/AccountProvider.js");
  const { UserWhistlePanel } = await import("../apps/web/src/profile/UserWhistlePanel.js");

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/auth/session"))
      return json({
        id: "me1",
        presentation: { username: "viewer", displayName: "Viewer", photoUrl: null, bio: null },
        transports: ["web"],
        platformRoles: [],
        managerCapabilities: [],
        communities: [],
        athletesCommunities: [],
      });
    if (url.pathname.includes("/whistles/users/"))
      return json({
        items: [],
        nextCursor: null,
        remainingToday: 9,
        resetsAt: null,
        serverNow: null,
      });
    return json({ items: [], isPlatformOwner: false, managerCapabilities: [] });
  }) as typeof fetch;

  const transport = { baseUrl: "http://api.test" };
  const tree = (tick: number) =>
    React.createElement(
      HoomaFrontendProvider,
      { transport },
      React.createElement(
        AccountProvider,
        null,
        React.createElement("span", { "data-tick": tick }),
        React.createElement(UserWhistlePanel, {
          username: "tony",
          recipientName: "Tony",
          compact: true,
        }),
      ),
    );
  const view = rtl.render(tree(0));
  rtl.fireEvent.click(await view.findByRole("button", { name: "Whistle" }));
  const input = (await view.findByPlaceholderText("Whistle Tony")) as HTMLInputElement;
  assert.equal(input.getAttribute("type"), "text");
  rtl.fireEvent.change(input, { target: { value: "hello" } });
  assert.equal(input.value, "hello");
  const send = view
    .getAllByRole("button", { name: /Whistle/ })
    .find((button) => button.getAttribute("type") === "submit");
  assert.ok(send && !(send as HTMLButtonElement).disabled, "typing enables Whistle");
  // A parent re-render must not clear what was typed or replace the field.
  view.rerender(tree(1));
  assert.equal(
    ((await view.findByPlaceholderText("Whistle Tony")) as HTMLInputElement).value,
    "hello",
  );
  rtl.fireEvent.click(view.getByRole("button", { name: "Close Whistle" }));
  assert.equal(view.queryByPlaceholderText("Whistle Tony"), null);
  rtl.cleanup();
});
