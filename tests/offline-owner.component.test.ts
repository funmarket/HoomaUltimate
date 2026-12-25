import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom";

const member = (id: string) => ({
  id,
  presentation: { username: id, displayName: id, photoUrl: null, bio: null },
  transports: ["web"],
  platformRoles: [],
  managerCapabilities: [],
  communities: [],
});
const KEY = "hooma-offline-owner";

test("without a signal the last confirmed athlete trains, and nothing reaches another account", async () => {
  const { React, rtl } = await openFlowDom(() => null);
  Object.defineProperty(globalThis, "localStorage", {
    value: window.localStorage,
    configurable: true,
  });
  let session: () => Response | Promise<Response> = () => Response.json(member("ana"));
  const saved: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/auth/session")) return session();
    if (url.includes("/training/") && init?.method) {
      saved.push(url);
      return Response.json({});
    }
    if (url.includes("/training/")) return Response.json({ items: [], nextCursor: null });
    return Response.json({ error: { message: "off" } }, { status: 404 });
  }) as typeof fetch;

  // The application's own context, as the page uses it.
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { AccountProvider, useAccount } = await import("../apps/web/src/account/AccountProvider");
  const { ArenaPage } = await import("@hooma/frontend/entries/arena");
  const { MemoryRouter, Route, Routes } = await import("react-router-dom");
  let account!: ReturnType<typeof useAccount>;
  function Page() {
    account = useAccount();
    return React.createElement(ArenaPage, {
      me: account.me,
      offlineOwnerId: account.offlineOwnerId,
      accountLoading: account.loading,
      accountError: account.error,
      notFound: null,
    });
  }
  const open = () =>
    rtl.render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "" } },
        React.createElement(
          AccountProvider,
          null,
          React.createElement(
            MemoryRouter,
            { initialEntries: ["/arena/training"] },
            React.createElement(
              Routes,
              null,
              React.createElement(Route, { path: "/arena/*", element: React.createElement(Page) }),
            ),
          ),
        ),
      ),
    );
  const who = (me: string | null, owner: string | null) =>
    rtl.waitFor(() => {
      assert.equal(account.loading, false);
      assert.deepEqual([account.me?.id ?? null, account.offlineOwnerId], [me, owner]);
    });

  let view = open();
  await who("ana", null);
  assert.equal(window.localStorage.getItem(KEY), "ana");
  view.unmount();

  // No signal: Ana trains, and the training waits on the phone.
  session = () => Promise.reject(new TypeError("Failed to fetch"));
  view = open();
  await who(null, "ana");
  await view.findByText(/No signal\. You can still train/);
  const tap = async (name: string | RegExp) =>
    rtl.fireEvent.click(await view.findByRole("button", { name }));
  await tap(/^At home/);
  await tap("Start Upper body");
  await tap("All 15 done");
  await tap("End");
  await tap("Save training");
  await view.findByText("Saved on this phone. It is sent when you are back online.");
  assert.deepEqual(saved, []);

  // The signal returns, but Ben is the one signed in: Ana's training stays hers.
  session = () => Response.json(member("ben"));
  rtl.act(() => void window.dispatchEvent(new window.Event("online")));
  await who("ben", null);
  await view.findByText(/Nothing yet/);
  assert.deepEqual(saved, []);
  assert.equal(window.localStorage.getItem(KEY), "ben");
  view.unmount();

  session = () => Response.json(member("ana"));
  view = open();
  await who("ana", null);
  await rtl.waitFor(() => assert.equal(saved.length, 1));
  view.unmount();

  // A refusal is an answer, not a missing signal.
  session = () => Response.json({ error: { message: "down" } }, { status: 503 });
  view = open();
  await who(null, null);
  assert.equal(window.localStorage.getItem(KEY), "ana");
  view.unmount();

  // Signing out forgets who trained here.
  session = () => Response.json(member("ana"));
  view = open();
  await who("ana", null);
  rtl.act(() => account.endSession());
  assert.equal(window.localStorage.getItem(KEY), null);
  view.unmount();
  session = () => Promise.reject(new TypeError("Failed to fetch"));
  view = open();
  await who(null, null);
  rtl.cleanup();
});
