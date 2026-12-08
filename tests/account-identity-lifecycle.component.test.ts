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
const member = (id: string) => ({
  id,
  presentation: { username: id, displayName: id, photoUrl: null, bio: null },
  transports: ["web"],
  platformRoles: [],
  managerCapabilities: [],
  communities: [],
});

async function setup() {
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
  const testing = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { AccountProvider, useAccount } = await import("../apps/web/src/account/AccountProvider");
  return { React, HoomaFrontendProvider, AccountProvider, useAccount, ...testing };
}

test("a delayed account read can never restore an account that has since signed out or been replaced", async () => {
  const t = await setup();
  const original = globalThis.fetch;
  const pending: Array<(value: unknown) => void> = [];
  let sessions = 0;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (url.endsWith("/api/public/v1/auth/session")) {
      sessions++;
      return new Promise<Response>((resolve) => pending.push((user) => resolve(json(user))));
    }
    if (url.includes("/teams/managed")) return json([]);
    if (url.includes("/admin/access"))
      return json({ isPlatformOwner: false, managerCapabilities: [] });
    throw new Error(`Unexpected ${url}`);
  };
  let account: ReturnType<typeof t.useAccount> | null = null;
  function Probe() {
    account = t.useAccount();
    return t.React.createElement("p", { "data-testid": "who" }, account.me?.id ?? "nobody");
  }
  try {
    const view = t.render(
      t.React.createElement(
        t.HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        t.React.createElement(t.AccountProvider, null, t.React.createElement(Probe)),
      ),
    );
    await t.waitFor(() => assert.equal(sessions, 1));

    // The member signs out while the first read is still in flight: the session is gone at once.
    t.act(() => account!.endSession());
    assert.equal(view.getByTestId("who").textContent, "nobody");
    // The late response for the account that just signed out must not bring it back.
    await t.act(async () => pending[0]!(member("account-a")));
    assert.equal(view.getByTestId("who").textContent, "nobody");

    // A newer read wins over an older one that resolves later, whichever order they finish in.
    let refreshes: Promise<boolean>[] = [];
    t.act(() => {
      refreshes = [account!.refresh(), account!.refresh()];
    });
    await t.waitFor(() => assert.equal(sessions, 3));
    await t.act(async () => pending[2]!(member("account-b")));
    await t.waitFor(() => assert.equal(view.getByTestId("who").textContent, "account-b"));
    await t.act(async () => {
      pending[1]!(member("account-a"));
      await Promise.all(refreshes);
    });
    assert.equal(view.getByTestId("who").textContent, "account-b");
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});
