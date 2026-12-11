import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import type { AdminUserDetail, AdminUserSearchItem } from "@hooma/contracts/platform-admin";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

function installDom() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/admin",
  });
  Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
  Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true });
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
  });
  Object.defineProperty(globalThis, "HTMLElement", {
    value: dom.window.HTMLElement,
    configurable: true,
  });
  Object.defineProperty(globalThis, "Element", { value: dom.window.Element, configurable: true });
  Object.defineProperty(globalThis, "Node", { value: dom.window.Node, configurable: true });
  Object.defineProperty(globalThis, "Event", { value: dom.window.Event, configurable: true });
  Object.defineProperty(globalThis, "FormData", { value: dom.window.FormData, configurable: true });
  return dom;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const adminUser: AdminUserSearchItem = {
  userId: "user-1",
  username: "member",
  displayName: "Member One",
  photoUrl: null,
  telegramUsername: null,
  hasWebCredential: true,
  lastLoginAt: null,
  activeSessionCount: 1,
  isPlatformAdmin: false,
  managerCapabilities: [],
};

const adminUserDetail: AdminUserDetail = {
  userId: "user-1",
  presentation: { username: "member", displayName: "Member One", photoUrl: null },
  identity: {
    web: { loginUsername: "member", email: "member@example.com", lastLoginAt: null },
    telegram: null,
  },
  access: { isPlatformAdmin: false, managerCapabilities: [] },
  security: {
    activeSessionCount: 1,
    sessions: [
      {
        id: "session-1",
        createdAt: "2026-09-18T10:00:00.000Z",
        lastSeenAt: "2026-09-18T10:30:00.000Z",
        expiresAt: "2026-09-25T10:00:00.000Z",
        revokedAt: null,
        isActive: true,
      },
    ],
  },
  moderation: {
    yellowCardCount: 2,
    isBanned: false,
    banExpiresAt: null,
    isReadOnly: false,
    readOnlyExpiresAt: null,
    isDisabled: false,
    activeSanctions: [],
    history: [],
  },
};

test("admin listbox avoids native select contrast and exposes readable options", async () => {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, writable: true, configurable: true });
  const { cleanup, fireEvent, render } = await import("@testing-library/react");
  const { ManagedEntities } = await import("../apps/web/src/admin/ManagedEntities");

  try {
    const view = render(
      React.createElement(ManagedEntities, {
        communities: [
          {
            id: "community-1",
            name: "Readable HOOMA",
            slug: "readable",
            city: "Tunis",
            houma: null,
          },
        ],
        teams: [],
        communitiesState: "ready",
        teamsState: "ready",
      }),
    );

    assert.equal(view.container.querySelector("select"), null);
    fireEvent.click(view.getByRole("button", { name: /Select a HOOMA/ }));
    assert.ok(view.getByRole("option", { name: /Readable HOOMA/ }));
    assert.ok(view.container.querySelector(".admin-select-menu"));
  } finally {
    cleanup();
    dom.window.close();
  }
});

test("admin user controls use controlled reason UI and refresh sanction status", async () => {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, writable: true, configurable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { AdminApp } = await import("../apps/web/src/admin/AdminApp");
  const { MemoryRouter, Route, Routes } = await import("react-router-dom");
  const originalFetch = globalThis.fetch;
  const requests: Array<{ method: string; path: string; body: unknown }> = [];

  try {
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      const method = init?.method ?? "GET";
      requests.push({
        method,
        path: `${url.pathname}${url.search}`,
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      if (method === "GET" && url.pathname === "/api/v1/admin/access") {
        return json({ isPlatformOwner: true, managerCapabilities: [] });
      }
      if (method === "GET" && url.pathname === "/api/v1/admin/overview") {
        return json({ users: 1, activePlatformAdmins: 1, activeAppManagers: 0, auditEntries: 0 });
      }
      if (method === "GET" && url.pathname === "/api/v1/admin/audit")
        return json({ items: [], nextCursor: null });
      if (method === "GET" && url.pathname === "/api/v1/admin/issues") return json([]);
      if (method === "GET" && url.pathname === "/api/v1/admin/managers") return json([]);
      if (method === "GET" && url.pathname === "/api/public/v1/communities")
        return json({ items: [], nextCursor: null });
      if (method === "GET" && url.pathname === "/api/v1/teams")
        return json({ items: [], nextCursor: null });
      if (method === "GET" && url.pathname === "/api/v1/admin/queues/places") return json([]);
      if (method === "GET" && url.pathname === "/api/v1/admin/queues/place-ownership")
        return json([]);
      if (method === "GET" && url.pathname === "/api/v1/admin/queues/pitch") return json([]);
      if (method === "GET" && url.pathname === "/api/v1/admin/queues/gamer-disputes")
        return json({ items: [] });
      if (method === "GET" && url.pathname === "/api/v1/admin/users") return json([adminUser]);
      if (method === "GET" && url.pathname === "/api/v1/admin/users/user-1")
        return json(adminUserDetail);
      if (method === "POST" && url.pathname === "/api/v1/admin/users/user-1/sanctions") {
        return json(
          { ok: true, moderation: { ...adminUserDetail.moderation, yellowCardCount: 3 } },
          201,
        );
      }
      return json({ error: { message: `Unexpected request: ${method} ${url.pathname}` } }, 500);
    };

    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(
          MemoryRouter,
          { initialEntries: ["/admin/people"] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: "/admin/*",
              element: React.createElement(AdminApp),
            }),
          ),
        ),
      ),
    );

    await waitFor(() => assert.ok(view.getByText("User security administration")));
    fireEvent.change(view.getByPlaceholderText("Search username, email, Telegram ID, or user id"), {
      target: { value: "member" },
    });
    fireEvent.click(view.getByRole("button", { name: "Search users" }));
    await waitFor(() => assert.ok(view.getByText("Member One")));
    fireEvent.click(view.getByRole("button", { name: "View user security" }));
    await waitFor(() => assert.ok(view.getByText("2 yellow cards")));
    assert.equal(view.container.querySelector("select"), null);
    assert.ok(view.getByRole("button", { name: /Warn \/ yellow card/ }));
    fireEvent.change(view.getByLabelText("Reason"), { target: { value: "abuse warning" } });
    fireEvent.click(view.getByRole("button", { name: "Apply user control" }));
    await waitFor(() => assert.ok(view.getByText("User control saved and audited.")));

    assert.ok(requests.some((request) => request.path === "/api/v1/admin/users/user-1/sanctions"));
    assert.deepEqual(
      requests.find((request) => request.path === "/api/v1/admin/users/user-1/sanctions")?.body,
      { actionType: "YELLOW_CARD_WARNING", reason: "abuse warning", expiresAt: null },
    );
    assert.equal(view.container.textContent?.includes("window.prompt"), false);
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
    dom.window.close();
  }
});

test("admin user selection ignores stale detail reads and never carries typed reasons between accounts", async () => {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, writable: true, configurable: true });
  const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { AdminApp } = await import("../apps/web/src/admin/AdminApp");
  const { MemoryRouter, Route, Routes } = await import("react-router-dom");
  const originalFetch = globalThis.fetch;
  const second: AdminUserSearchItem = {
    ...adminUser,
    userId: "user-2",
    username: "other",
    displayName: "Member Two",
  };
  const secondDetail: AdminUserDetail = {
    ...adminUserDetail,
    userId: "user-2",
    presentation: { username: "other", displayName: "Member Two", photoUrl: null },
  };
  const held: Record<string, () => void> = {};
  const hold = (key: string) => new Promise<void>((release) => (held[key] = release));
  let firstDetailMode: "hold" | "fail" | "ok" = "hold";
  let holdSanction = true;
  let holdSecondDetail = false;

  try {
    globalThis.fetch = async (input, init) => {
      const { pathname } = new URL(String(input));
      const method = init?.method ?? "GET";
      if (pathname === "/api/v1/admin/access")
        return json({ isPlatformOwner: true, managerCapabilities: [] });
      if (pathname === "/api/v1/admin/overview")
        return json({ users: 2, activePlatformAdmins: 1, activeAppManagers: 0, auditEntries: 0 });
      if (pathname === "/api/v1/admin/audit") return json({ items: [], nextCursor: null });
      if (pathname === "/api/v1/admin/users") return json([adminUser, second]);
      if (pathname === "/api/v1/admin/users/user-2") {
        if (holdSecondDetail) await hold("detail-2");
        return json(secondDetail);
      }
      if (pathname === "/api/v1/admin/users/user-1" && method === "GET") {
        if (firstDetailMode === "hold") await hold("detail-1");
        if (firstDetailMode === "fail")
          return json({ error: { message: "Detail unavailable" } }, 500);
        return json(adminUserDetail);
      }
      if (pathname === "/api/v1/admin/users/user-1/sanctions" && method === "POST") {
        if (holdSanction) await hold("sanction-1");
        return json({ ok: true, moderation: adminUserDetail.moderation }, 201);
      }
      if (pathname === "/api/public/v1/communities" || pathname === "/api/v1/teams")
        return json({ items: [], nextCursor: null });
      if (pathname === "/api/v1/admin/queues/gamer-disputes") return json({ items: [] });
      if (
        pathname === "/api/v1/admin/issues" ||
        pathname === "/api/v1/admin/managers" ||
        pathname.startsWith("/api/v1/admin/queues/")
      )
        return json([]);
      return json({ error: { message: `Unexpected request: ${method} ${pathname}` } }, 500);
    };
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(
          MemoryRouter,
          { initialEntries: ["/admin/people"] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: "/admin/*",
              element: React.createElement(AdminApp),
            }),
          ),
        ),
      ),
    );
    await waitFor(() => assert.ok(view.getByText("User security administration")));
    fireEvent.change(view.getByPlaceholderText("Search username, email, Telegram ID, or user id"), {
      target: { value: "member" },
    });
    fireEvent.click(view.getByRole("button", { name: "Search users" }));
    await waitFor(() => assert.ok(view.getByText("Member Two")));
    const open = () => view.getAllByRole("button", { name: "View user security" });
    const detailHeading = () =>
      view.container.querySelector(".admin-user-detail-panel h3")?.textContent;

    // A late detail for the first account cannot replace the newer selection.
    fireEvent.click(open()[0]!);
    fireEvent.click(open()[1]!);
    await waitFor(() => assert.equal(detailHeading(), "Member Two"));
    await act(async () => {
      held["detail-1"]!();
    });
    assert.equal(detailHeading(), "Member Two");

    // A failed selection leaves no previous account actionable.
    firstDetailMode = "fail";
    fireEvent.click(open()[0]!);
    await waitFor(() => assert.ok(view.getByText("Detail unavailable")));
    assert.equal(view.container.querySelector(".admin-user-detail-panel"), null);

    // A mutation finishing for account one cannot pull the selection back, and typed text stays with its account.
    firstDetailMode = "ok";
    fireEvent.click(open()[0]!);
    await waitFor(() => assert.equal(detailHeading(), "Member One"));
    fireEvent.change(view.getByLabelText("Reason"), { target: { value: "abuse warning" } });
    fireEvent.click(view.getByRole("button", { name: "Apply user control" }));
    await waitFor(() => assert.ok(held["sanction-1"]));
    fireEvent.click(open()[1]!);
    await waitFor(() => assert.equal(detailHeading(), "Member Two"));
    assert.equal((view.getByLabelText("Reason") as HTMLInputElement).value, "");
    await act(async () => {
      held["sanction-1"]!();
    });
    await waitFor(() => assert.ok(view.getByText("User control saved and audited.")));
    assert.equal(detailHeading(), "Member Two");
    assert.equal((view.getByLabelText("Reason") as HTMLInputElement).value, "");

    // A readback for an account that is no longer selected neither fetches nor supersedes
    // the read of the account that is.
    fireEvent.click(open()[0]!);
    await waitFor(() => assert.equal(detailHeading(), "Member One"));
    fireEvent.change(view.getByLabelText("Reason"), { target: { value: "second warning" } });
    fireEvent.click(view.getByRole("button", { name: "Apply user control" }));
    await waitFor(() => assert.ok(held["sanction-1"]));
    holdSecondDetail = true;
    fireEvent.click(open()[1]!);
    await waitFor(() => assert.ok(held["detail-2"]));
    await act(async () => {
      held["sanction-1"]!();
    });
    await waitFor(() => assert.ok(view.getByText("User control saved and audited.")));
    await act(async () => {
      held["detail-2"]!();
    });
    await waitFor(() => assert.equal(detailHeading(), "Member Two"));
    holdSecondDetail = false;

    // A new search clears the selection even for a read that began before it.
    firstDetailMode = "hold";
    fireEvent.click(open()[0]!);
    await waitFor(() => assert.ok(held["detail-1"]));
    fireEvent.click(view.getByRole("button", { name: "Search users" }));
    await waitFor(() =>
      assert.equal(view.container.querySelector(".admin-user-detail-panel"), null),
    );
    await act(async () => {
      held["detail-1"]!();
    });
    assert.equal(view.container.querySelector(".admin-user-detail-panel"), null);
  } finally {
    globalThis.fetch = originalFetch;
    holdSanction = false;
    cleanup();
    dom.window.close();
  }
});
