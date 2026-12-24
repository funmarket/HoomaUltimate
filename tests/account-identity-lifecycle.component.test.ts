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

test("a new identity never inherits the previous account's authority while its own is still loading", async () => {
  const t = await setup();
  const original = globalThis.fetch;
  let user = member("account-a");
  let managed: unknown[] = [{ id: "team-a" }];
  let authorityReads = 0;
  let releaseAuthority: () => void = () => undefined;
  let hold: Promise<void> | null = null;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (url.endsWith("/api/public/v1/auth/session")) return json(user);
    if (hold) {
      authorityReads++;
      await hold;
    }
    if (url.includes("/teams/managed")) return json(managed);
    if (url.includes("/admin/access"))
      return json({ isPlatformOwner: user.id === "account-a", managerCapabilities: [] });
    throw new Error(`Unexpected ${url}`);
  };
  const seen: string[] = [];
  let account: ReturnType<typeof t.useAccount> | null = null;
  function Probe() {
    account = t.useAccount();
    seen.push(
      `${account.me?.id ?? "nobody"}|teams=${account.managedTeams.length}|control=${account.hasPlatformControlAccess}`,
    );
    return null;
  }
  try {
    t.render(
      t.React.createElement(
        t.HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        t.React.createElement(t.AccountProvider, null, t.React.createElement(Probe)),
      ),
    );
    await t.waitFor(() => assert.equal(account?.me?.id, "account-a"));
    await t.act(async () => account!.loadAccountAuthority());
    await t.waitFor(() => assert.ok(seen.at(-1) === "account-a|teams=1|control=true"));

    // The session now belongs to account B; B's authority reads are slow.
    user = member("account-b");
    managed = [];
    hold = new Promise<void>((resolve) => (releaseAuthority = resolve));
    seen.length = 0;
    t.act(() => void account!.refresh());
    await t.waitFor(() => assert.ok(seen.some((state) => state.startsWith("account-b"))));
    t.act(() => void account!.loadAccountAuthority());
    await t.waitFor(() => assert.equal(authorityReads, 2));
    // No state exposes account B with account A's teams or platform control.
    assert.ok(
      seen
        .filter((state) => state.startsWith("account-b"))
        .every((s) => s === "account-b|teams=0|control=false"),
      seen.join(" ; "),
    );
    await t.act(async () => releaseAuthority());
    await t.waitFor(() => assert.ok(seen.at(-1) === "account-b|teams=0|control=false"));
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("a pending account read that resolves after unmount applies nothing", async () => {
  const t = await setup();
  const original = globalThis.fetch;
  let release: (user: unknown) => void = () => undefined;
  const requests: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    requests.push(url);
    if (url.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (url.endsWith("/api/public/v1/auth/session"))
      return new Promise<Response>((resolve) => (release = (u) => resolve(json(u))));
    return json([]);
  };
  const states: string[] = [];
  function Probe() {
    const { me } = t.useAccount();
    states.push(me?.id ?? "nobody");
    return null;
  }
  try {
    const view = t.render(
      t.React.createElement(
        t.HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        t.React.createElement(t.AccountProvider, null, t.React.createElement(Probe)),
      ),
    );
    await t.waitFor(() => assert.ok(typeof release === "function"));
    view.unmount();
    const before = requests.length;
    await t.act(async () => release(member("account-a")));
    await new Promise((resolve) => setTimeout(resolve, 30));
    // An applied read would go on to load that account's teams and platform access.
    assert.deepEqual(requests.slice(before), []);
    assert.ok(!states.includes("account-a"));
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("reopening the menu retries failed authority reads and reflects same-account role changes", async () => {
  const t = await setup();
  const original = globalThis.fetch;
  let teamsStatus = 503;
  let isPlatformOwner = false;
  let reads = 0;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/banners/")) return json({}, 404);
    if (url.endsWith("/api/public/v1/auth/session")) return json(member("account-a"));
    if (url.includes("/admin/access")) return json({ isPlatformOwner, managerCapabilities: [] });
    if (url.includes("/teams/managed")) {
      reads++;
      return json(isPlatformOwner ? [{ id: "team-a" }] : [], teamsStatus);
    }
    throw new Error(`Unexpected ${url}`);
  };
  let account: ReturnType<typeof t.useAccount> | null = null;
  function Probe() {
    account = t.useAccount();
    return null;
  }
  try {
    t.render(
      t.React.createElement(
        t.HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        t.React.createElement(t.AccountProvider, null, t.React.createElement(Probe)),
      ),
    );
    await t.waitFor(() => assert.equal(account?.me?.id, "account-a"));
    assert.equal(reads, 0);
    await t.act(async () => account!.loadAccountAuthority());
    assert.equal(account!.hasPlatformControlAccess, false);

    teamsStatus = 200;
    isPlatformOwner = true;
    await t.act(async () => account!.loadAccountAuthority());
    assert.equal(account!.managedTeams.length, 1);
    assert.equal(account!.hasPlatformControlAccess, true);

    isPlatformOwner = false;
    await t.act(async () => account!.loadAccountAuthority());
    assert.equal(account!.managedTeams.length, 0);
    assert.equal(account!.hasPlatformControlAccess, false);
    assert.equal(reads, 3);
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});
