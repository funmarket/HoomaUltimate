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

test("the User Card preserves a typed draft through one-tap HOOMA-G and localizes only the preset", async () => {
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

  const clock = Date.now();
  const expiresAt = new Date(clock + 3_600_000).toISOString();
  const sent: unknown[] = [];
  const { changeInterfaceLanguage } = await import("@hooma/ui/i18n");
  let saved:
    | {
        id: string;
        body: string;
        authorUserId: string;
        createdAt: string;
        expiresAt: string;
        hoomaG: string;
      }
    | undefined;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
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
    if (url.pathname.includes("/whistles/users/")) {
      if (init?.method === "POST") {
        sent.push(JSON.parse(String(init.body)));
        saved = {
          id: "save",
          body: "⚽ What a save!",
          authorUserId: "me1",
          createdAt: new Date(clock + 1).toISOString(),
          expiresAt,
          hoomaG: "save",
        };
        return json(
          { whistle: saved, remainingToday: 8, dailyLimit: 11, resetsAt: expiresAt },
          201,
        );
      }
      const ordinary = {
        id: "ordinary",
        body: "Typed text stays English",
        authorUserId: "tony",
        createdAt: new Date(clock).toISOString(),
        expiresAt,
      };
      return json({
        items: saved ? [ordinary, saved] : [ordinary],
        nextCursor: null,
        dailyLimit: 11,
        remainingToday: saved ? 8 : 9,
        resetsAt: expiresAt,
        serverNow: new Date(clock).toISOString(),
      });
    }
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
  const trigger = view.getByRole("button", { name: "HOOMA-G" });
  await rtl.act(async () => {
    rtl.fireEvent.click(trigger);
  });
  const popup = view.getByRole("region", { name: "HOOMA-G" });
  assert.equal(popup.querySelectorAll("img").length, 11);
  assert.deepEqual(sent, []);
  await rtl.act(async () => {
    rtl.fireEvent.click(rtl.within(popup).getByRole("button", { name: "What a save!" }));
  });
  assert.deepEqual(sent, [{ hoomaG: "save" }]);
  assert.equal(view.queryByRole("region", { name: "HOOMA-G" }), null);
  assert.ok(document.activeElement === trigger, "focus returns to the picker trigger");
  assert.equal(input.value, "hello");
  assert.ok(view.container.querySelector(".whistle-hooma-g-ball.is-confirmed"));
  assert.match(view.container.textContent ?? "", /8\/11/);
  await rtl.act(async () => changeInterfaceLanguage("ar", { explicit: false }));
  assert.ok(view.getByText("مريڨل ما تخافش"));
  assert.ok(view.getByText("Typed text stays English"));
  rtl.fireEvent.click(view.getByRole("button", { name: "سكّر الويسل" }));
  rtl.fireEvent.click(await view.findByRole("button", { name: "Whistle" }));
  await view.findByText("مريڨل ما تخافش");
  assert.equal(view.container.querySelector(".whistle-hooma-g-ball.is-confirmed"), null);
  assert.deepEqual(sent, [{ hoomaG: "save" }]);
  rtl.cleanup();
  dom.window.close();
});
