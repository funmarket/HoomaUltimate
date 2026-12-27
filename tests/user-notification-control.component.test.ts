import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

// prettier-ignore
function installDom() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
    pretendToBeVisual: true,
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
  Object.defineProperty(globalThis, "Element", {
    value: dom.window.Element,
    configurable: true,
  });
  Object.defineProperty(globalThis, "Node", { value: dom.window.Node, configurable: true });
  Object.defineProperty(globalThis, "Event", { value: dom.window.Event, configurable: true });

  // jsdom does not implement the Popover API that the shared anchored-overlay primitive uses.
  const elementProto = dom.window.Element.prototype as unknown as {
    matches: (selector: string) => boolean;
  };
  const nativeMatches = elementProto.matches;
  elementProto.matches = function matches(this: Element, selector: string) {
    if (selector === ":popover-open") return this.hasAttribute("data-popover-open");
    return nativeMatches.call(this, selector);
  };
  const htmlProto = dom.window.HTMLElement.prototype as unknown as {
    showPopover: () => void;
    hidePopover: () => void;
  };
  htmlProto.showPopover = function showPopover(this: HTMLElement) {
    this.setAttribute("data-popover-open", "");
  };
  htmlProto.hidePopover = function hidePopover(this: HTMLElement) {
    this.removeAttribute("data-popover-open");
  };
  const dialogProto = dom.window.HTMLDialogElement.prototype as unknown as {
    showModal: () => void;
    close: () => void;
  };
  dialogProto.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  dialogProto.close = function close(this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new dom.window.Event("close"));
  };
  return dom;
}

// prettier-ignore
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Stubs the fine-pointer hover capability query the shared overlay primitive uses. */
// prettier-ignore
function enableFinePointerHover(dom, matches = true) {
  dom.window.matchMedia = (query) => ({
    matches: query === "(hover: hover) and (pointer: fine)" ? matches : false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  });
}

/** Captures the pending-close timer so the grace period can be asserted without real waiting. */
// prettier-ignore
function captureCloseTimers(dom) {
  const originalSetTimeout = dom.window.setTimeout;
  const originalClearTimeout = dom.window.clearTimeout;
  const timers = [];
  dom.window.setTimeout = (callback, delay) => {
    const entry = { callback, delay, cleared: false };
    timers.push(entry);
    return entry;
  };
  dom.window.clearTimeout = (handle) => {
    if (handle && typeof handle === "object" && "cleared" in handle) handle.cleared = true;
  };
  return {
    pending: () => timers.filter((entry) => !entry.cleared),
    restore: () => {
      dom.window.setTimeout = originalSetTimeout;
      dom.window.clearTimeout = originalClearTimeout;
    },
  };
}

/** Minimal bell harness: one unread moderation notice served by the mocked transport. */
// prettier-ignore
async function renderBell(dom) {
  const React = await import("react");
  Object.defineProperty(globalThis, "React", {
    value: React,
    writable: true,
    configurable: true,
  });
  const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { UserNotificationControl } = await import(
    "../apps/web/src/notifications/UserNotificationControl"
  );
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if ((init?.method ?? "GET") === "GET" && url.pathname === "/api/v1/notifications") {
      return json({
        unreadCount: 1,
        items: [
          {
            id: "n1",
            type: "MODERATION_YELLOW_CARD",
            actorUserId: "admin-1",
            strikeNumber: 1,
            expiresAt: null,
            createdAt: "2026-09-19T10:00:00.000Z",
            readAt: null,
          },
        ],
      });
    }
    if (init?.method === "POST" && url.pathname === "/api/v1/notifications/n1/read") {
      return json({ ok: true });
    }
    return json({ error: { message: "unexpected" } }, 500);
  };

  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(UserNotificationControl, { enabled: true }),
    ),
  );

  return { view, act, cleanup, fireEvent, waitFor, originalFetch };
}

// prettier-ignore
test("notification bell shows unread moderation notice and marks it read", async () => {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", {
    value: React,
    writable: true,
    configurable: true,
  });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { UserNotificationControl } = await import(
    "../apps/web/src/notifications/UserNotificationControl"
  );
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];

  try {
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      requests.push(`${init?.method ?? "GET"} ${url.pathname}`);
      if ((init?.method ?? "GET") === "GET" && url.pathname === "/api/v1/notifications") {
        return json({
          unreadCount: 1,
          items: [
            {
              id: "n1",
              type: "MODERATION_YELLOW_CARD",
              actorUserId: "admin-1",
              strikeNumber: 1,
              expiresAt: null,
              createdAt: "2026-09-19T10:00:00.000Z",
              readAt: null,
            },
          ],
        });
      }
      if (init?.method === "POST" && url.pathname === "/api/v1/notifications/n1/read") {
        return json({ ok: true });
      }
      return json({ error: { message: "unexpected" } }, 500);
    };

    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(UserNotificationControl, { enabled: true }),
      ),
    );

    await waitFor(() =>
      assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i })),
    );
    fireEvent.click(view.getByRole("button", { name: /Notifications, 1 unread/i }));
    assert.ok(view.getByText(/Yellow card warning/i));
    fireEvent.click(view.getByRole("button", { name: /Yellow card warning/i }));
    await waitFor(() =>
      assert.ok(requests.includes("POST /api/v1/notifications/n1/read")),
    );
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
    dom.window.close();
  }
});

// prettier-ignore
test("bell shows a cleared sanction and resyncs when the server rejects the read", async () => {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", {
    value: React,
    writable: true,
    configurable: true,
  });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { UserNotificationControl } = await import(
    "../apps/web/src/notifications/UserNotificationControl"
  );
  const originalFetch = globalThis.fetch;
  let listCalls = 0;

  try {
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      if ((init?.method ?? "GET") === "GET" && url.pathname === "/api/v1/notifications") {
        listCalls += 1;
        return json({
          unreadCount: 1,
          items: [
            {
              id: "n2",
              type: "MODERATION_SANCTION_CLEARED",
              actorUserId: "admin-1",
              strikeNumber: null,
              expiresAt: null,
              createdAt: "2026-09-19T12:00:00.000Z",
              readAt: null,
            },
          ],
        });
      }
      if (init?.method === "POST" && url.pathname === "/api/v1/notifications/n2/read") {
        return json(
          { error: { code: "USER_NOTIFICATION_NOT_FOUND", message: "Notification not found" } },
          404,
        );
      }
      return json({ error: { message: "unexpected" } }, 500);
    };

    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(UserNotificationControl, { enabled: true }),
      ),
    );

    await waitFor(() =>
      assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i })),
    );
    fireEvent.click(view.getByRole("button", { name: /Notifications, 1 unread/i }));
    await waitFor(() => assert.equal(listCalls, 2));
    assert.ok(view.getByText(/Sanction cleared/i));
    assert.ok(view.getByText(/Lifted/i));

    const callsBeforeRead = listCalls;
    fireEvent.click(view.getByRole("button", { name: /Sanction cleared/i }));
    await waitFor(() => assert.ok(listCalls > callsBeforeRead));
    assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i }));
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
    dom.window.close();
  }
});

// prettier-ignore
test("bell reports the server unread total and the panel is a viewport-placed top-layer popover", async () => {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", {
    value: React,
    writable: true,
    configurable: true,
  });
  const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { UserNotificationControl } = await import(
    "../apps/web/src/notifications/UserNotificationControl"
  );
  const originalFetch = globalThis.fetch;
  let unreadCount = 5;
  const inboxQueries: URLSearchParams[] = [];
  let resolveModeration!: (response: Response) => void;

  const openings: string[][] = [];
  const htmlProto = dom.window.HTMLElement.prototype as unknown as {
    showPopover: () => void;
  };
  const showPopover = htmlProto.showPopover;
  htmlProto.showPopover = function (this: HTMLElement) {
    openings.push([this.style.left, this.style.top, this.style.width]);
    showPopover.call(this);
  };
  Object.defineProperty(dom.window, "innerWidth", { value: 390 });

  try {
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      if ((init?.method ?? "GET") === "GET" && url.pathname === "/api/v1/notifications") {
        inboxQueries.push(url.searchParams);
        if (url.searchParams.get("unread") === "true" && unreadCount === 0)
          return json({ unreadCount: 0, items: [] });
        if (url.searchParams.get("category") === "moderation")
          return await new Promise<Response>((resolve) => {
            resolveModeration = resolve;
          });
        // The server total is larger than the visible list; the UI must report the server value.
        return json({
          unreadCount,
          items: [
            {
              id: "n9",
              type: "MODERATION_YELLOW_CARD",
              actorUserId: "admin-1",
              strikeNumber: 1,
              expiresAt: null,
              createdAt: "2026-09-19T10:00:00.000Z",
              readAt: null,
            },
          ],
        });
      }
      if (init?.method === "POST" && url.pathname === "/api/v1/notifications/n9/read") {
        unreadCount = 4;
        return json({ ok: true });
      }
      if (init?.method === "POST" && url.pathname === "/api/v1/notifications/read-all") {
        unreadCount = 0;
        return json({ unreadCount: 0 });
      }
      return json({ error: { message: "unexpected" } }, 500);
    };

    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(UserNotificationControl, { enabled: true }),
      ),
    );

    await waitFor(() =>
      assert.ok(view.getByRole("button", { name: /Notifications, 5 unread/i })),
    );
    const trigger = view.getByRole("button", { name: /Notifications, 5 unread/i });
    const anchor = trigger.parentElement!;
    anchor.getBoundingClientRect = () => new dom.window.DOMRect(274, 7, 44, 44);
    fireEvent.click(trigger);
    assert.deepEqual(openings, [["8px", "59px", "374px"]]);

    const panel = document.querySelector(".hooma-notification-popover");
    assert.ok(panel);
    assert.equal(panel.getAttribute("popover"), "auto");
    await waitFor(() =>
      assert.ok((panel as HTMLElement).style.maxHeight.length > 0),
    );
    assert.ok(Number.parseFloat((panel as HTMLElement).style.left) >= 0);

    // Native Escape, light dismiss and opening another auto popover close before toggle fires.
    const closed = new dom.window.Event("toggle");
    Object.defineProperty(closed, "newState", { value: "closed" });
    (panel as HTMLElement).hidePopover();
    fireEvent(panel, closed);
    assert.equal(trigger.getAttribute("aria-expanded"), "false");
    assert.equal(document.querySelector(".hooma-notification-popover"), null);

    fireEvent.click(trigger);
    assert.deepEqual(openings, [
      ["8px", "59px", "374px"],
      ["8px", "59px", "374px"],
    ]);

    const category = view.getByRole("combobox", { name: "Notification category" });
    const list = document.querySelector<HTMLElement>(".hooma-notification-list");
    assert.ok(list);
    fireEvent.change(category, { target: { value: "moderation" } });
    await waitFor(() => assert.equal(inboxQueries.at(-1)?.get("category"), "moderation"));
    assert.equal(list.getAttribute("aria-busy"), "true");
    fireEvent.change(category, { target: { value: "security" } });
    await act(async () => {
      resolveModeration(
        json({
          unreadCount,
          items: [{
            id: "n9", type: "MODERATION_YELLOW_CARD", actorUserId: "admin-1",
            strikeNumber: 1, expiresAt: null, createdAt: "2026-09-19T10:00:00.000Z", readAt: null,
          }],
        }),
      );
    });
    await waitFor(() => assert.equal(inboxQueries.at(-1)?.get("category"), "security"));
    await waitFor(() => assert.equal(list.getAttribute("aria-busy"), "false"));
    fireEvent.click(view.getByRole("button", { name: "Unread", exact: true }));
    await waitFor(() => assert.equal(inboxQueries.at(-1)?.get("unread"), "true"));
    assert.equal(inboxQueries.at(-1)?.has("category"), false);
    fireEvent.click(view.getByRole("button", { name: /Yellow card warning/i }));
    await waitFor(() =>
      assert.ok(view.getByRole("button", { name: /Notifications, 4 unread/i })),
    );
    const readAll = view.getByRole("button", { name: "Read All" });
    fireEvent.click(readAll);
    await waitFor(() => assert.ok(view.getByRole("button", { name: "Marking as read…" })));
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 0 unread/i })));
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
    dom.window.close();
  }
});

const bellPopover = () => document.querySelector(".hooma-notification-popover");

// prettier-ignore
test("booking notification opens its server supplied deep link immediately and marks read without waiting", async () => {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, writable: true, configurable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { UserNotificationControl } = await import("../apps/web/src/notifications/UserNotificationControl");
  const originalFetch = globalThis.fetch;
  let resolveRead!: (response: Response) => void;
  let readCalls = 0;
  const navigations: string[] = [];

  try {
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      if ((init?.method ?? "GET") === "GET" && url.pathname === "/api/v1/notifications") {
        return json({ unreadCount: 1, items: [{
          id: "booking-notification-1", type: "PITCH_BOOKING_CREATED", actorUserId: "owner-1",
          strikeNumber: null, expiresAt: null, createdAt: "2026-11-30T10:00:00.000Z",
          readAt: null, actionHref: "/pitch/bookings/booking_1",
        }] });
      }
      if (init?.method === "POST" && url.pathname === "/api/v1/notifications/booking-notification-1/read") {
        readCalls += 1;
        return await new Promise<Response>((resolve) => { resolveRead = resolve; });
      }
      return json({ error: { message: "unexpected" } }, 500);
    };

    const view = render(React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(UserNotificationControl, { enabled: true, onNavigate: (href: string) => {
        navigations.push(href);
      } }),
    ));

    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i })));
    fireEvent.click(view.getByRole("button", { name: /Notifications, 1 unread/i }));
    assert.equal(view.queryByRole("button", { name: "View booking", exact: true }), null);
    fireEvent.click(view.getByRole("button", { name: "New Pitch booking, unread" }));
    assert.deepEqual(navigations, ["/pitch/bookings/booking_1"]);
    assert.equal(bellPopover(), null, "destination navigation dismisses the notification menu");
    await waitFor(() => assert.equal(readCalls, 1));
    resolveRead(json({ ok: true }));
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
    dom.window.close();
  }
});

// prettier-ignore
test("a pointer-opened notification panel closes after the pointer leaves the bell and the panel", async () => {
  const dom = installDom();
  enableFinePointerHover(dom);
  const { view, act, cleanup, fireEvent, waitFor, originalFetch } = await renderBell(dom);

  try {
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i })));
    const trigger = view.getByRole("button", { name: /Notifications, 1 unread/i });
    fireEvent.pointerDown(trigger, { pointerType: "mouse" });
    fireEvent.click(trigger);
    await waitFor(() => assert.ok(bellPopover()));

    const timers = captureCloseTimers(dom);
    fireEvent.pointerMove(document.body, { pointerType: "mouse", clientX: 4, clientY: 520 });
    const pending = timers.pending();
    timers.restore();

    assert.equal(pending.length, 1);
    assert.ok(pending[0].delay >= 150 && pending[0].delay <= 200, `grace was ${pending[0].delay}ms`);

    await act(async () => {
      pending[0].callback();
    });
    assert.equal(bellPopover(), null);
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});

// prettier-ignore
test("crossing the bell-to-panel gap keeps the notification panel open", async () => {
  const dom = installDom();
  enableFinePointerHover(dom);
  const { view, cleanup, fireEvent, waitFor, originalFetch } = await renderBell(dom);

  try {
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i })));
    const trigger = view.getByRole("button", { name: /Notifications, 1 unread/i });
    fireEvent.pointerDown(trigger, { pointerType: "mouse" });
    fireEvent.click(trigger);
    await waitFor(() => assert.ok(bellPopover()));

    const timers = captureCloseTimers(dom);
    fireEvent.pointerMove(document.body, { pointerType: "mouse", clientX: 4, clientY: 520 });
    const pending = timers.pending();
    assert.equal(pending.length, 1);

    fireEvent.pointerMove(bellPopover(), { pointerType: "mouse", clientX: 140, clientY: 220 });
    assert.equal(pending[0].cleared, true);
    assert.equal(timers.pending().length, 0);

    fireEvent.pointerMove(document.body, { pointerType: "mouse", clientX: 4, clientY: 520 });
    const second = timers.pending();
    assert.equal(second.length, 1);
    fireEvent.pointerMove(trigger, { pointerType: "mouse", clientX: 300, clientY: 20 });
    assert.equal(second[0].cleared, true);
    timers.restore();

    assert.ok(bellPopover());
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});

// prettier-ignore
test("a fine pointer opens notifications on hover and dismisses after leaving both surfaces", async () => {
  const dom = installDom();
  enableFinePointerHover(dom);
  const { view, act, cleanup, fireEvent, waitFor, originalFetch } = await renderBell(dom);
  try {
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i })));
    const trigger = view.getByRole("button", { name: /Notifications, 1 unread/i });
    // A page change can place the bell under a resting pointer: that alone never opens it.
    await act(async () => {
      trigger.parentElement!.dispatchEvent(new dom.window.Event("pointerenter"));
    });
    assert.equal(bellPopover(), null);
    fireEvent.pointerMove(document.body, { pointerType: "mouse", clientX: 4, clientY: 520 });
    await act(async () => {
      trigger.parentElement!.dispatchEvent(new dom.window.Event("pointerenter"));
    });
    await waitFor(() => assert.ok(bellPopover()));
    assert.ok(view.getByText(/Yellow card warning/i));

    const timers = captureCloseTimers(dom);
    fireEvent.pointerMove(document.body, { pointerType: "mouse", clientX: 4, clientY: 520 });
    const pending = timers.pending();
    timers.restore();
    assert.equal(pending.length, 1);
    await act(async () => pending[0].callback());
    assert.equal(bellPopover(), null);
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});

// prettier-ignore
test("coarse pointers keep the notification bell tap-to-toggle", async () => {
  const dom = installDom();
  enableFinePointerHover(dom, false);
  const { view, cleanup, fireEvent, waitFor, originalFetch } = await renderBell(dom);
  try {
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i })));
    fireEvent.pointerEnter(view.getByRole("button", { name: /Notifications, 1 unread/i }), { pointerType: "touch" });
    assert.equal(bellPopover(), null);
    fireEvent.click(view.getByRole("button", { name: /Notifications, 1 unread/i }));
    await waitFor(() => assert.ok(bellPopover()));
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});

// prettier-ignore
test("a keyboard-opened notification panel is not closed by pointer movement", async () => {
  const dom = installDom();
  enableFinePointerHover(dom);
  const { view, cleanup, fireEvent, waitFor, originalFetch } = await renderBell(dom);

  try {
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i })));
    const trigger = view.getByRole("button", { name: /Notifications, 1 unread/i });
    // Keyboard activation: click without a pointerdown.
    fireEvent.click(trigger);
    await waitFor(() => assert.ok(bellPopover()));

    const timers = captureCloseTimers(dom);
    fireEvent.pointerMove(document.body, { pointerType: "mouse", clientX: 4, clientY: 520 });
    const pending = timers.pending();
    timers.restore();

    assert.equal(pending.length, 0);
    assert.ok(bellPopover());
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});

// prettier-ignore
test("touch/coarse pointers keep the bell click-toggle behaviour", async () => {
  const dom = installDom();
  const { view, cleanup, fireEvent, waitFor, originalFetch } = await renderBell(dom);

  try {
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i })));
    const trigger = view.getByRole("button", { name: /Notifications, 1 unread/i });
    fireEvent.pointerDown(trigger, { pointerType: "touch" });
    fireEvent.click(trigger);
    await waitFor(() => assert.ok(bellPopover()));

    const timers = captureCloseTimers(dom);
    fireEvent.pointerMove(document.body, { pointerType: "touch", clientX: 4, clientY: 520 });
    const pending = timers.pending();
    timers.restore();

    assert.equal(pending.length, 0);
    assert.ok(bellPopover());

    fireEvent.click(trigger);
    assert.equal(bellPopover(), null);
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});

// prettier-ignore
test("a failed refresh keeps the last server unread state and Retry recovers", async () => {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, writable: true, configurable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { UserNotificationControl } = await import("../apps/web/src/notifications/UserNotificationControl");
  const originalFetch = globalThis.fetch;
  let listCalls = 0;

  try {
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      if ((init?.method ?? "GET") === "GET" && url.pathname === "/api/v1/notifications") {
        listCalls += 1;
        if (listCalls === 2) throw new Error("temporary network failure");
        return json({
          unreadCount: listCalls > 2 ? 2 : 1,
          items: [{
            id: "retry-notice", type: "MODERATION_YELLOW_CARD", actorUserId: "admin-1",
            strikeNumber: 1, expiresAt: null, createdAt: "2026-09-19T10:00:00.000Z", readAt: null,
          }],
        });
      }
      return json({ error: { message: "unexpected" } }, 500);
    };

    const view = render(React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(UserNotificationControl, { enabled: true }),
    ));
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i })));
    fireEvent.click(view.getByRole("button", { name: /Notifications, 1 unread/i }));
    fireEvent.click(view.getByRole("button", { name: "Refresh notifications" }));
    await waitFor(() => assert.ok(view.getByRole("alert").textContent?.includes("temporary network failure")));
    assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i }));
    assert.ok(view.getByRole("button", { name: /Yellow card warning/i }));

    fireEvent.click(view.getByRole("button", { name: "Retry" }));
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 2 unread/i })));
    assert.equal(view.queryByRole("alert"), null);
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
    dom.window.close();
  }
});

// prettier-ignore
test("account switching discards an older in-flight inbox response", async () => {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, writable: true, configurable: true });
  const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { UserNotificationControl } = await import("../apps/web/src/notifications/UserNotificationControl");
  const originalFetch = globalThis.fetch;
  let resolveFirst!: (response: Response) => void;
  let calls = 0;

  try {
    globalThis.fetch = async () => {
      calls += 1;
      if (calls === 1) return await new Promise<Response>((resolve) => { resolveFirst = resolve; });
      return json({
        unreadCount: 4,
        items: [{
          id: "account-b-notice", type: "MODERATION_SANCTION_CLEARED", actorUserId: "admin-1",
          strikeNumber: null, expiresAt: null, createdAt: "2026-09-19T12:00:00.000Z", readAt: null,
        }],
      });
    };

    const transport = { baseUrl: "http://api.test" };
    const renderControl = (viewerId: string) => React.createElement(
      HoomaFrontendProvider,
      { transport },
      React.createElement(UserNotificationControl, { enabled: true, key: viewerId }),
    );
    const view = render(renderControl("account-a"));
    await waitFor(() => assert.equal(calls, 1));
    view.rerender(renderControl("account-b"));
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 4 unread/i })));
    fireEvent.click(view.getByRole("button", { name: /Notifications, 4 unread/i }));
    assert.ok(view.getByRole("button", { name: /Sanction cleared/i }));
    assert.ok(view.getByText(/Lifted/i));

    await act(async () => {
      resolveFirst(json({
        unreadCount: 1,
        items: [{
          id: "account-a-notice", type: "MODERATION_YELLOW_CARD", actorUserId: "admin-1",
          strikeNumber: 1, expiresAt: null, createdAt: "2026-09-19T10:00:00.000Z", readAt: null,
        }],
      }));
    });
    assert.equal(view.queryByRole("button", { name: /Yellow card warning/i }), null);
    assert.ok(view.getByRole("button", { name: /Notifications, 4 unread/i }));
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
    dom.window.close();
  }
});

// prettier-ignore
test("visibility refreshes coalesce while one inbox request is already running", async () => {
  const dom = installDom();
  Object.defineProperty(dom.window.document, "visibilityState", { configurable: true, value: "visible" });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, writable: true, configurable: true });
  const { act, cleanup, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { UserNotificationControl } = await import("../apps/web/src/notifications/UserNotificationControl");
  const originalFetch = globalThis.fetch;
  let resolveList!: (response: Response) => void;
  let listCalls = 0;

  try {
    globalThis.fetch = async () => {
      listCalls += 1;
      return await new Promise<Response>((resolve) => { resolveList = resolve; });
    };
    const view = render(React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(UserNotificationControl, { enabled: true }),
    ));
    await waitFor(() => assert.equal(listCalls, 1));
    dom.window.document.dispatchEvent(new dom.window.Event("visibilitychange"));
    dom.window.document.dispatchEvent(new dom.window.Event("visibilitychange"));
    assert.equal(listCalls, 1);

    await act(async () => {
      resolveList(json({ unreadCount: 3, items: [] }));
    });
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 3 unread/i })));
    assert.equal(listCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
    dom.window.close();
  }
});

// prettier-ignore
async function renderAccountScopedBell(dom, options) {
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, writable: true, configurable: true });
  const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { UserNotificationControl } = await import("../apps/web/src/notifications/UserNotificationControl");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = options.fetcher;

  const tree = (account: string) => React.createElement(
    HoomaFrontendProvider,
    { transport: { baseUrl: "http://api.test", getHeaders: () => ({ "x-test-account": account }) } },
    React.createElement(UserNotificationControl, {
      enabled: true,
      key: account,
      telegramRuntime: options.telegramRuntime ?? false,
      ...(options.onNavigate ? { onNavigate: options.onNavigate } : {}),
    }),
  );
  return { view: render(tree(options.account ?? "a")), tree, act, cleanup, fireEvent, waitFor, originalFetch };
}

// prettier-ignore
test("opening refreshes the inbox and a stale list cannot undo a successful read", async () => {
  const dom = installDom();
  let listCalls = 0;
  let readCalls = 0;
  let resolveStale!: (response: Response) => void;
  const testUi = await renderAccountScopedBell(dom, { fetcher: async (input, init) => {
    const url = new URL(String(input));
    if ((init?.method ?? "GET") === "GET" && url.pathname === "/api/v1/notifications") {
      listCalls += 1;
      if (listCalls === 2) return await new Promise<Response>((resolve) => { resolveStale = resolve; });
      const read = listCalls > 2;
      return json({ unreadCount: read ? 0 : 1, items: [{
        id: "open-read-race", type: "MODERATION_YELLOW_CARD", actorUserId: "admin-1", strikeNumber: 1,
        expiresAt: null, createdAt: "2026-09-19T10:00:00.000Z", readAt: read ? "2026-09-19T10:01:00.000Z" : null,
      }] });
    }
    if (init?.method === "POST" && url.pathname === "/api/v1/notifications/open-read-race/read") {
      readCalls += 1;
      return json({ ok: true });
    }
    return json({ error: { message: "unexpected" } }, 500);
  }});

  try {
    const { view, act, fireEvent, waitFor } = testUi;
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i })));
    fireEvent.click(view.getByRole("button", { name: /Notifications, 1 unread/i }));
    await waitFor(() => assert.equal(listCalls, 2));
    fireEvent.click(view.getByRole("button", { name: /Yellow card warning/i }));
    await waitFor(() => assert.equal(readCalls, 1));
    await act(async () => resolveStale(json({ unreadCount: 1, items: [{
      id: "open-read-race", type: "MODERATION_YELLOW_CARD", actorUserId: "admin-1", strikeNumber: 1,
      expiresAt: null, createdAt: "2026-09-19T10:00:00.000Z", readAt: null,
    }] })));
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 0 unread/i })));
    assert.equal(listCalls, 3);
    assert.equal(view.getByRole("button", { name: /Yellow card warning/i }).closest("article")?.getAttribute("data-unread"), "false");
    fireEvent.click(view.getByRole("button", { name: /Yellow card warning/i }));
    await waitFor(() => assert.equal(readCalls, 1));
  } finally {
    globalThis.fetch = testUi.originalFetch;
    testUi.cleanup();
    dom.window.close();
  }
});

// prettier-ignore
test("a pending mark-read cannot navigate or change the next account after switching", async () => {
  const dom = installDom();
  const navigations: string[] = [];
  let resolveRead!: (response: Response) => void;
  let readCalls = 0;
  const testUi = await renderAccountScopedBell(dom, {
    onNavigate: (href: string) => navigations.push(href),
    fetcher: async (input, init) => {
      const url = new URL(String(input));
      if ((init?.method ?? "GET") === "GET" && url.pathname === "/api/v1/notifications") {
        const other = new Headers(init?.headers).get("x-test-account") === "b";
        return json({ unreadCount: other ? 4 : 1, items: [{
          id: other ? "account-b-notice" : "account-a-link", type: "PITCH_BOOKING_CREATED", actorUserId: "owner-1",
          strikeNumber: null, expiresAt: null, createdAt: "2026-09-19T10:00:00.000Z", readAt: null,
          ...(other ? {} : { actionHref: "/pitch/bookings/account-a" }),
        }] });
      }
      if (init?.method === "POST" && url.pathname === "/api/v1/notifications/account-a-link/read") {
        readCalls += 1;
        return await new Promise<Response>((resolve) => { resolveRead = resolve; });
      }
      return json({ error: { message: "unexpected" } }, 500);
    },
  });

  try {
    const { view, act, fireEvent, waitFor } = testUi;
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i })));
    fireEvent.click(view.getByRole("button", { name: /Notifications, 1 unread/i }));
    const notice = view.getByRole("button", { name: "New Pitch booking, unread" });
    fireEvent.click(notice);
    await waitFor(() => assert.equal(readCalls, 1));
    assert.deepEqual(navigations, ["/pitch/bookings/account-a"]);
    view.rerender(testUi.tree("b"));
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 4 unread/i })));
    fireEvent.click(view.getByRole("button", { name: /Notifications, 4 unread/i }));
    await act(async () => resolveRead(json({ ok: true })));
    assert.deepEqual(navigations, ["/pitch/bookings/account-a"]);
    assert.ok(view.getByRole("button", { name: /Notifications, 4 unread/i }));
    assert.equal(readCalls, 1);
  } finally {
    globalThis.fetch = testUi.originalFetch;
    testUi.cleanup();
    dom.window.close();
  }
});

// prettier-ignore
test("recovery actions coalesce and a pending result cannot enter a switched account", async () => {
  const dom = installDom();
  let resolveRecovery!: (response: Response) => void;
  let recoveryCalls = 0;
  const testUi = await renderAccountScopedBell(dom, {
    telegramRuntime: true,
    fetcher: async (input, init) => {
      const url = new URL(String(input));
      if ((init?.method ?? "GET") === "GET" && url.pathname === "/api/v1/notifications") {
        const other = new Headers(init?.headers).get("x-test-account") === "b";
        return json(other ? { unreadCount: 3, items: [{
          id: "account-b-notice", type: "MODERATION_YELLOW_CARD", actorUserId: "admin-1", strikeNumber: 1,
          expiresAt: null, createdAt: "2026-09-19T10:00:00.000Z", readAt: null,
        }] } : { unreadCount: 1, items: [{
          id: "account-a-recovery", type: "PASSWORD_RECOVERY", actorUserId: "user-1", strikeNumber: null,
          expiresAt: "2026-09-19T11:00:00.000Z", createdAt: "2026-09-19T10:00:00.000Z", readAt: null,
        }] });
      }
      if (init?.method === "POST" && url.pathname.endsWith("/account-a-recovery/code")) {
        recoveryCalls += 1;
        return await new Promise<Response>((resolve) => { resolveRecovery = resolve; });
      }
      return json({ error: { message: "unexpected" } }, 500);
    },
  });

  try {
    const { view, act, fireEvent, waitFor } = testUi;
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i })));
    fireEvent.click(view.getByRole("button", { name: /Notifications, 1 unread/i }));
    const notice = view.getByRole("button", { name: /Password recovery/i });
    fireEvent.click(notice);
    fireEvent.click(notice);
    await waitFor(() => assert.equal(recoveryCalls, 1));
    view.rerender(testUi.tree("b"));
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 3 unread/i })));
    fireEvent.click(view.getByRole("button", { name: /Notifications, 3 unread/i }));
    await act(async () => resolveRecovery(json({ code: "private-recovery-secret", expiresAt: "2026-09-19T11:00:00.000Z" })));
    assert.equal(view.queryByText(/private-recovery-secret/), null);
    assert.ok(view.getByRole("button", { name: /Notifications, 3 unread/i }));
    assert.ok(view.getByRole("button", { name: /Yellow card warning/i }));
    assert.equal(recoveryCalls, 1);
  } finally {
    globalThis.fetch = testUi.originalFetch;
    testUi.cleanup();
    dom.window.close();
  }
});

// prettier-ignore
test("recovery of an already-read notice invalidates an older list without decrementing unread", async () => {
  const dom = installDom();
  let listCalls = 0;
  let recoveryCalls = 0;
  let resolveStale!: (response: Response) => void;
  const notice = {
    id: "read-recovery", type: "PASSWORD_RECOVERY", actorUserId: "user-1", strikeNumber: null,
    expiresAt: new Date(Date.now() + 60_000).toISOString(), createdAt: "2026-09-19T10:00:00.000Z",
    readAt: "2026-09-19T10:01:00.000Z",
  };
  const testUi = await renderAccountScopedBell(dom, { telegramRuntime: true, fetcher: async (input, init) => {
    const url = new URL(String(input));
    if ((init?.method ?? "GET") === "GET" && url.pathname === "/api/v1/notifications") {
      listCalls += 1;
      if (listCalls === 2) return await new Promise<Response>((resolve) => { resolveStale = resolve; });
      return json({ unreadCount: 7, items: [notice] });
    }
    if (init?.method === "POST" && url.pathname.endsWith("/read-recovery/code")) {
      recoveryCalls += 1;
      return json({ code: "test-recovery-code", expiresAt: notice.expiresAt });
    }
    return json({ error: { message: "unexpected" } }, 500);
  }});
  try {
    const { view, act, fireEvent, waitFor } = testUi;
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 7 unread/i })));
    fireEvent.click(view.getByRole("button", { name: /Notifications, 7 unread/i }));
    await waitFor(() => assert.equal(listCalls, 2));
    fireEvent.click(view.getByRole("button", { name: /Password recovery/i }));
    await waitFor(() => assert.ok(view.getByText(/test-recovery-code/)));
    assert.ok(view.getByRole("button", { name: /Notifications, 7 unread/i }));
    await act(async () => resolveStale(json({ unreadCount: 99, items: [notice] })));
    await waitFor(() => assert.equal(listCalls, 3));
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 7 unread/i })));
    fireEvent.click(view.getByRole("button", { name: /Password recovery/i }));
    assert.equal(recoveryCalls, 1);
    assert.ok(view.getByRole("button", { name: /Notifications, 7 unread/i }));
  } finally {
    globalThis.fetch = testUi.originalFetch;
    testUi.cleanup();
    dom.window.close();
  }
});

// prettier-ignore
for (const ending of ["close", "hidden", "pagehide", "expiry", "runtime"] as const) {
  test(`recovery plaintext is cleared on ${ending} and cannot be revealed again`, async (t) => {
    const dom = installDom();
    let now = Date.now();
    t.mock.method(Date, "now", () => now);
    let expire: (() => void) | undefined;
    const nativeTimeout = dom.window.setTimeout.bind(dom.window);
    dom.window.setTimeout = ((callback, delay, ...args) => {
      if (delay === 60_000) { expire = callback as () => void; return 99999; }
      return nativeTimeout(callback, delay, ...args);
    }) as typeof dom.window.setTimeout;
    let recoveryCalls = 0;
    const expiresAt = new Date(now + 60_000).toISOString();
    const testUi = await renderAccountScopedBell(dom, { telegramRuntime: true, fetcher: async (input, init) => {
      const url = new URL(String(input));
      if ((init?.method ?? "GET") === "GET") return json({ unreadCount: 0, items: [{
        id: "private-display", type: "PASSWORD_RECOVERY", createdAt: new Date(now).toISOString(),
        readAt: new Date(now).toISOString(), expiresAt,
      }] });
      if (url.pathname.endsWith("/private-display/code")) {
        recoveryCalls += 1;
        return json({ code: "private-display-secret", expiresAt });
      }
      return json({ ok: true });
    }});
    try {
      const { view, act, fireEvent, waitFor } = testUi;
      await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 0 unread/i })));
      fireEvent.click(view.getByRole("button", { name: /Notifications, 0 unread/i }));
      fireEvent.click(await view.findByRole("button", { name: /Password recovery/i }));
      await waitFor(() => assert.ok(view.getByText(/private-display-secret/)));
      if (ending === "close") fireEvent.click(view.getByRole("button", { name: /Notifications, 0 unread/i }));
      if (ending === "hidden") {
        Object.defineProperty(dom.window.document, "visibilityState", { value: "hidden", configurable: true });
        fireEvent(dom.window.document, new dom.window.Event("visibilitychange"));
      }
      if (ending === "pagehide") fireEvent(dom.window, new dom.window.Event("pagehide"));
      if (ending === "expiry") {
        // The code is painted before React runs the effect that schedules its expiry.
        await waitFor(() => assert.ok(expire));
        now += 60_001;
        await act(async () => expire!());
      }
      if (ending === "runtime") {
        const React = await import("react");
        const { HoomaFrontendProvider } = await import("@hooma/frontend");
        const { UserNotificationControl } = await import("../apps/web/src/notifications/UserNotificationControl");
        view.rerender(React.createElement(HoomaFrontendProvider, { transport: { baseUrl: "http://api.test" } },
          React.createElement(UserNotificationControl, { enabled: true, telegramRuntime: false, key: "a" })));
      }
      await waitFor(() => assert.equal(view.queryByText(/private-display-secret/), null));
      if (view.getByRole("button", { name: /Notifications, 0 unread/i }).getAttribute("aria-expanded") === "false")
        fireEvent.click(view.getByRole("button", { name: /Notifications, 0 unread/i }));
      fireEvent.click(await view.findByRole("button", { name: /Password recovery/i }));
      assert.equal(recoveryCalls, 1);
      assert.equal(view.queryByText(/private-display-secret/), null);
    } finally {
      globalThis.fetch = testUi.originalFetch;
      testUi.cleanup();
      dom.window.close();
    }
  });
}

// prettier-ignore
test("a recovery result after closing the panel cannot reappear on reopen", async () => {
  const dom = installDom();
  let resolveRecovery!: (response: Response) => void;
  let recoveryCalls = 0;
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const testUi = await renderAccountScopedBell(dom, { telegramRuntime: true, fetcher: async (input, init) => {
    if ((init?.method ?? "GET") === "GET") return json({ unreadCount: 1, items: [{
      id: "pending-private", type: "PASSWORD_RECOVERY", createdAt: new Date().toISOString(), readAt: null, expiresAt,
    }] });
    recoveryCalls += 1;
    return await new Promise<Response>((resolve) => { resolveRecovery = resolve; });
  }});
  try {
    const { view, act, fireEvent, waitFor } = testUi;
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 1 unread/i })));
    fireEvent.click(view.getByRole("button", { name: /Notifications, 1 unread/i }));
    fireEvent.click(await view.findByRole("button", { name: /Password recovery/i }));
    await waitFor(() => assert.equal(recoveryCalls, 1));
    fireEvent.click(view.getByRole("button", { name: /Notifications, 1 unread/i }));
    await act(async () => resolveRecovery(json({ code: "late-private-secret", expiresAt })));
    fireEvent.click(view.getByRole("button", { name: /Notifications/i }));
    fireEvent.click(await view.findByRole("button", { name: /Password recovery/i }));
    assert.equal(view.queryByText(/late-private-secret/), null);
    assert.equal(recoveryCalls, 1);
  } finally {
    globalThis.fetch = testUi.originalFetch;
    testUi.cleanup();
    dom.window.close();
  }
});

// prettier-ignore
for (const type of ["DIRECT_USER_WHISTLE", "RIDE_WHISTLE", "PASSWORD_RECOVERY", "MODERATION_TEMPORARY_BAN"] as const) {
  test(`refresh reconciles retained older ${type} with its expiry policy`, async (t) => {
    const dom = installDom();
    let now = Date.now();
    t.mock.method(Date, "now", () => now);
    const expiry = now + 60_000;
    const temporary = type !== "MODERATION_TEMPORARY_BAN";
    const title = { DIRECT_USER_WHISTLE: "New whistle", RIDE_WHISTLE: "New ride whistle", PASSWORD_RECOVERY: "Password recovery", MODERATION_TEMPORARY_BAN: "Temporary ban" }[type];
    const head = { id: "recent", type: "MODERATION_YELLOW_CARD", createdAt: new Date(now).toISOString(), readAt: null };
    const older = { id: "older", type, createdAt: new Date(now - 60_000).toISOString(), readAt: null, expiresAt: new Date(expiry).toISOString() };
    const ui = await renderAccountScopedBell(dom, { fetcher: async (input) => {
      const url = new URL(String(input));
      return json({ unreadCount: now < expiry || !temporary ? 2 : 1, items: url.searchParams.has("cursor") ? [older] : [head], ...(url.searchParams.has("cursor") ? {} : { nextCursor: "older-page" }) });
    }});
    try {
      const { view, fireEvent, waitFor } = ui;
      fireEvent.click(await view.findByRole("button", { name: /Notifications, 2 unread/i }));
      fireEvent.click(await view.findByRole("button", { name: "Load more", exact: true }));
      await waitFor(() => assert.ok(view.getByText(new RegExp(title, "i"))));
      now = expiry + 1;
      fireEvent.click(view.getByRole("button", { name: "Refresh notifications" }));
      await waitFor(() => {
        assert.ok(view.getByRole("button", { name: new RegExp(`Notifications, ${temporary ? 1 : 2} unread`, "i") }));
        assert.equal(Boolean(view.queryByText(new RegExp(title, "i"))), !temporary);
      });
    } finally {
      globalThis.fetch = ui.originalFetch;
      ui.cleanup();
      dom.window.close();
    }
  });
}

// prettier-ignore
test("opening a direct notice shows history and reply together, retries safely and revalidates revoked access", async () => {
  const dom = installDom();
  dom.window.HTMLElement.prototype.scrollTo = () => {};
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const message = { id: "message", authorUserId: "peer", body: "Meet at the entrance?", createdAt: new Date().toISOString(), expiresAt };
  let read = false, historyCalls = 0, sends = 0, revoked = false;
  let finishSend!: (response: Response) => void;
  const sentBodies: unknown[] = [];
  const ui = await renderAccountScopedBell(dom, { fetcher: async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/v1/notifications") return json({ unreadCount: read ? 0 : 1, items: [{ id: "direct-notice", type: "DIRECT_USER_WHISTLE", createdAt: message.createdAt, expiresAt, readAt: read ? message.createdAt : null }] });
    if (url.pathname.endsWith("/whistle-action")) return json({ kind: "OPEN_WHISTLE", expiresAt, conversation: { kind: "USER_DIRECT", username: "authorized-peer" } });
    if (url.pathname.endsWith("/read")) { read = true; return json({ ok: true }); }
    if (url.pathname.endsWith("/whistle")) {
      historyCalls++;
      if (historyCalls === 1) return json({ error: { code: "TEMPORARY", message: "Connection interrupted" } }, 503);
      if (revoked) return json({ error: { code: "FORBIDDEN", message: "Access revoked" } }, 403);
      return json({ items: [message], remainingToday: 10, resetsAt: expiresAt, nextCursor: null });
    }
    if (url.pathname === "/api/v1/whistles/users/authorized-peer") {
      sends++; sentBodies.push(JSON.parse(String(init?.body)));
      if (sends === 1) return json({ error: { code: "TEMPORARY", message: "Send interrupted" } }, 503);
      return new Promise<Response>(resolve => { finishSend = resolve; });
    }
    throw new Error(`Unexpected transport ${url.pathname}`);
  }});
  try {
    const { view, fireEvent, waitFor, act } = ui;
    fireEvent.click(await view.findByRole("button", { name: /Notifications, 1 unread/ }));
    fireEvent.click(await view.findByRole("button", { name: "New whistle, unread" }));
    await waitFor(() => assert.ok(view.getByRole("dialog", { name: "Whistle conversation" })));
    assert.equal(bellPopover(), null, "opening the conversation dismisses the notification menu");
    fireEvent.click(await view.findByRole("button", { name: "Retry conversation" }));
    await waitFor(() => assert.ok(view.getByText(message.body)));
    const input = view.getByLabelText("Reply to this conversation");
    fireEvent.change(input, { target: { value: "Yes, see you there!" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => assert.equal(sends, 1));
    await view.findByText("Send interrupted");
    assert.equal((input as HTMLInputElement).value, "Yes, see you there!");
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => assert.ok(finishSend));
    fireEvent.change(input, { target: { value: "A newer unsent draft" } });
    await act(async () => finishSend(json({ whistle: message, remainingToday: 9, resetsAt: expiresAt })));
    await waitFor(() => assert.equal((input as HTMLInputElement).value, "A newer unsent draft"));
    assert.deepEqual(sentBodies, [1, 2].map(() => ({ body: "Yes, see you there!", notificationId: "direct-notice" })));
    await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 0 unread/ })));
    revoked = true;
    await act(async () => fireEvent(dom.window, new dom.window.Event("focus")));
    await waitFor(() => assert.equal(view.queryByText(message.body), null));
    assert.equal(view.queryByLabelText("Reply to this conversation"), null);
  } finally { globalThis.fetch = ui.originalFetch; ui.cleanup(); dom.window.close(); }
});

// prettier-ignore
for (const ending of ["close", "account", "expiry"] as const) {
  test(`pending notification history cannot appear after ${ending}`, async () => {
    const dom = installDom();
    dom.window.HTMLElement.prototype.scrollTo = () => {};
    let finishHistory!: (response: Response) => void;
    let expire: (() => void) | undefined;
    const nativeTimeout = dom.window.setTimeout.bind(dom.window);
    dom.window.setTimeout = ((callback, delay, ...args) => {
      if (Number(delay) > 59000 && Number(delay) <= 60000) { expire = callback as () => void; return 99999; }
      return nativeTimeout(callback, delay, ...args);
    }) as typeof dom.window.setTimeout;
    const expiresAt = new Date(Date.now() + 60000).toISOString();
    const ui = await renderAccountScopedBell(dom, { fetcher: async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/v1/notifications") return json({ unreadCount: 1, items: [{ id: "private-conversation", type: "DIRECT_USER_WHISTLE", createdAt: new Date().toISOString(), readAt: null, expiresAt }] });
      if (url.pathname.endsWith("/whistle-action")) return json({ kind: "OPEN_WHISTLE", expiresAt, conversation: { kind: "USER_DIRECT", username: "authorized-peer" } });
      if (url.pathname.endsWith("/read")) return json({ ok: true });
      if (url.pathname.endsWith("/whistle")) return new Promise<Response>(resolve => { finishHistory = resolve; });
      throw new Error(`Unexpected transport ${url.pathname}`);
    }});
    try {
      const { view, fireEvent, waitFor, act, tree } = ui;
      fireEvent.click(await view.findByRole("button", { name: /Notifications, 1 unread/ }));
      fireEvent.click(await view.findByRole("button", { name: "New whistle, unread" }));
      await waitFor(() => assert.ok(finishHistory));
      if (ending === "close") fireEvent.click(view.getByRole("button", { name: "Close conversation" }));
      if (ending === "account") view.rerender(tree("different-account"));
      if (ending === "expiry") { assert.ok(expire); await act(async () => expire!()); }
      await act(async () => finishHistory(json({ items: [{ id: "late", authorUserId: "peer", body: "private late body", createdAt: new Date().toISOString(), expiresAt }], remainingToday: 10, resetsAt: expiresAt, nextCursor: null })));
      assert.equal(view.queryByText("private late body"), null);
      assert.equal(view.queryByLabelText("Reply to this conversation"), null);
    } finally { globalThis.fetch = ui.originalFetch; ui.cleanup(); dom.window.close(); }
  });
}

// prettier-ignore
test("hidden inbox polling stays quiet and foreground refreshes coalesce", async () => {
  const dom = installDom();
  let poll!: () => void;
  dom.window.setInterval = ((callback) => { poll = callback as () => void; return 99999; }) as typeof dom.window.setInterval;
  let requests = 0;
  const ui = await renderAccountScopedBell(dom, { fetcher: async () => {
    requests++;
    return json({ unreadCount: 0, items: [] });
  }});
  try {
    const { view, fireEvent, waitFor, act } = ui;
    await view.findByRole("button", { name: /Notifications, 0 unread/ });
    const initial = requests;
    Object.defineProperty(dom.window.document, "visibilityState", { value: "hidden", configurable: true });
    await act(async () => { poll(); fireEvent(dom.window, new dom.window.Event("focus")); });
    assert.equal(requests, initial);
    Object.defineProperty(dom.window.document, "visibilityState", { value: "visible", configurable: true });
    await act(async () => {
      fireEvent(dom.window.document, new dom.window.Event("visibilitychange"));
      fireEvent(dom.window, new dom.window.Event("focus"));
    });
    await waitFor(() => assert.equal(requests, initial + 1));
  } finally { globalThis.fetch = ui.originalFetch; ui.cleanup(); dom.window.close(); }
});

for (const contextType of ["RIDE", "RIDE_REQUEST_RESPONSE"] as const) {
  test(`${contextType} notification opens and replies inline with exact authorized identity`, async () => {
    const dom = installDom();
    dom.window.HTMLElement.prototype.scrollTo = () => {};
    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    const contextId = contextType === "RIDE" ? "public-request" : "exact-selected-response";
    const noticeId = `notice-${contextType}`;
    const message = {
      id: "message",
      authorUserId: "peer",
      body: "Meet at the entrance?",
      createdAt: new Date().toISOString(),
      expiresAt,
    };
    let read = false;
    let revoked = false;
    const sent: { path: string; body: unknown }[] = [];
    const ui = await renderAccountScopedBell(dom, {
      fetcher: async (input, init) => {
        const path = new URL(String(input)).pathname;
        if (path === "/api/v1/notifications")
          return json({
            unreadCount: read ? 0 : 1,
            items: [
              {
                id: noticeId,
                type: "RIDE_WHISTLE",
                createdAt: message.createdAt,
                expiresAt,
                readAt: read ? message.createdAt : null,
              },
            ],
          });
        if (path.endsWith("/whistle-action"))
          return json({
            kind: "OPEN_WHISTLE",
            expiresAt,
            conversation: { kind: contextType, contextId },
          });
        if (path.endsWith("/read")) {
          read = true;
          return json({ ok: true });
        }
        if (path.endsWith("/whistle"))
          return revoked
            ? json({ error: { message: "Access revoked" } }, 403)
            : json({ items: [message], remainingToday: 10, resetsAt: expiresAt, nextCursor: null });
        if (path === `/api/v1/whistles/contexts/${contextType}/${contextId}`) {
          sent.push({ path, body: JSON.parse(String(init?.body)) });
          return json({ whistle: message, remainingToday: 9, resetsAt: expiresAt });
        }
        throw new Error(`Unexpected transport ${path}`);
      },
    });
    try {
      const { view, fireEvent, waitFor } = ui;
      fireEvent.click(await view.findByRole("button", { name: /Notifications, 1 unread/ }));
      fireEvent.click(await view.findByRole("button", { name: "New ride whistle, unread" }));
      await view.findByText(message.body);
      const input = view.getByLabelText("Reply to this conversation");
      fireEvent.change(input, { target: { value: "Ready at the gate" } });
      fireEvent.submit(input.closest("form")!);
      await waitFor(() =>
        assert.deepEqual(sent, [
          {
            path: `/api/v1/whistles/contexts/${contextType}/${contextId}`,
            body: { body: "Ready at the gate", notificationId: noticeId },
          },
        ]),
      );
      await waitFor(() => assert.ok(view.getByRole("button", { name: /Notifications, 0 unread/ })));
      revoked = true;
      fireEvent.click(view.getByRole("button", { name: "Close conversation" }));
      fireEvent.click(view.getByRole("button", { name: /Notifications, 0 unread/ }));
      fireEvent.click(view.getByRole("button", { name: "New ride whistle" }));
      await view.findByText("This Whistle conversation is unavailable.");
      assert.equal(view.queryByText(message.body), null);
      assert.equal(view.queryByLabelText("Reply to this conversation"), null);
    } finally {
      ui.cleanup();
      dom.window.close();
    }
  });
}

test("the open notification bell changes language without replacing its anchored panel", async () => {
  const dom = installDom();
  const { view, act, cleanup, fireEvent, waitFor, originalFetch } = await renderBell(dom);
  const { changeInterfaceLanguage, setInterfaceProduct } = await import("@hooma/ui");

  try {
    await act(async () => setInterfaceProduct("play"));
    const trigger = await view.findByRole("button", { name: "Notifications, 1 unread" });
    fireEvent.click(trigger);
    await view.findByRole("button", { name: "Yellow card warning, unread" });
    const openPanel = bellPopover();
    assert.ok(openPanel);

    await act(async () => {
      await changeInterfaceLanguage("fr", { explicit: false });
    });

    await view.findByRole("button", { name: "Avertissement : carton jaune, non lu" });
    assert.ok(view.getByRole("group", { name: "Filtres des notifications" }));
    assert.ok(view.getByText("Premier avertissement"));
    assert.equal(bellPopover(), openPanel);
    assert.equal(trigger.getAttribute("aria-expanded"), "true");
  } finally {
    cleanup();
    await changeInterfaceLanguage("en", { explicit: false });
    await setInterfaceProduct("home");
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});
