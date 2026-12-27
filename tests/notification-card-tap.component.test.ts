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

function installDom() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "https://hooma.test/",
    pretendToBeVisual: true,
  });
  Object.defineProperty(globalThis, "window", {
    value: dom.window,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(globalThis, "document", {
    value: dom.window.document,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(globalThis, "HTMLElement", {
    value: dom.window.HTMLElement,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(globalThis, "SVGElement", {
    value: dom.window.SVGElement,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(globalThis, "Node", {
    value: dom.window.Node,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    writable: true,
    configurable: true,
  });
  dom.window.HTMLElement.prototype.scrollTo = () => {};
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

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function renderNotifications(options: {
  items: readonly Record<string, unknown>[];
  markRead?: () => Promise<Response>;
  whistleAction?: () => Promise<Response>;
  whistleHistory?: () => Promise<Response>;
  recoveryCode?: () => Promise<Response>;
  telegramRuntime?: boolean;
}) {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, writable: true, configurable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { UserNotificationControl } =
    await import("../apps/web/src/notifications/UserNotificationControl");
  const originalFetch = globalThis.fetch;
  const navigations: string[] = [];
  let readCalls = 0;

  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    if (method === "GET" && url.pathname === "/api/v1/notifications") {
      return json({
        unreadCount: options.items.filter((item) => item.readAt === null).length,
        items: options.items,
      });
    }
    if (method === "POST" && url.pathname.endsWith("/read")) {
      readCalls += 1;
      return options.markRead ? options.markRead() : json({ ok: true });
    }
    if (method === "GET" && url.pathname.endsWith("/whistle-action")) {
      return options.whistleAction
        ? options.whistleAction()
        : json({ error: { message: "unexpected whistle action" } }, 500);
    }
    if (method === "GET" && url.pathname.endsWith("/whistle")) {
      return options.whistleHistory
        ? options.whistleHistory()
        : json({
            items: [],
            remainingToday: 10,
            resetsAt: new Date(Date.now() + 60_000).toISOString(),
            nextCursor: null,
          });
    }
    if (
      method === "POST" &&
      url.pathname.includes("/api/v1/auth/password-recovery/notifications/")
    ) {
      return options.recoveryCode
        ? options.recoveryCode()
        : json({ error: { message: "unexpected recovery" } }, 500);
    }
    return json({ error: { message: `unexpected ${method} ${url.pathname}` } }, 500);
  };

  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(UserNotificationControl, {
        enabled: true,
        telegramRuntime: options.telegramRuntime ?? false,
        onNavigate: (href: string) => navigations.push(href),
      }),
    ),
  );

  return {
    dom,
    view,
    fireEvent,
    waitFor,
    navigations,
    readCalls: () => readCalls,
    dispose() {
      globalThis.fetch = originalFetch;
      cleanup();
      dom.window.close();
    },
  };
}

const arenaChallengeNotice = {
  id: "arena-notice-1",
  type: "ARENA_CHALLENGE_RECEIVED",
  actorUserId: "athlete-1",
  strikeNumber: null,
  expiresAt: null,
  createdAt: "2026-11-30T10:00:00.000Z",
  readAt: null,
  actionHref: "/arena/challenges/c1",
};

test("tapping the text opens the destination", async () => {
  const ui = await renderNotifications({ items: [arenaChallengeNotice] });
  try {
    const trigger = await ui.view.findByRole("button", { name: /Notifications, 1 unread/i });
    ui.fireEvent.click(trigger);

    const cardButton = await ui.view.findByRole("button", {
      name: "New Arena challenge, unread",
    });
    assert.ok(cardButton.querySelector(".hooma-notification-chevron"));

    ui.fireEvent.click(ui.view.getByText("New Arena challenge"));
    assert.deepEqual(ui.navigations, ["/arena/challenges/c1"]);
    await ui.waitFor(() => assert.equal(ui.readCalls(), 1));
  } finally {
    ui.dispose();
  }
});

test("a failed mark-read still opens it", async () => {
  const ui = await renderNotifications({
    items: [arenaChallengeNotice],
    markRead: async () => json({ error: { message: "Database temporarily unavailable" } }, 503),
  });
  try {
    const trigger = await ui.view.findByRole("button", { name: /Notifications, 1 unread/i });
    ui.fireEvent.click(trigger);

    ui.fireEvent.click(ui.view.getByText("New Arena challenge"));
    assert.deepEqual(ui.navigations, ["/arena/challenges/c1"]);
    await ui.waitFor(() => assert.equal(ui.readCalls(), 1));
  } finally {
    ui.dispose();
  }
});

test("there is no separate link", async () => {
  const ui = await renderNotifications({ items: [arenaChallengeNotice] });
  try {
    const trigger = await ui.view.findByRole("button", { name: /Notifications, 1 unread/i });
    ui.fireEvent.click(trigger);

    await ui.view.findByText("New Arena challenge");
    assert.equal(ui.view.queryByText("View challenge")?.textContent ?? null, null);
    assert.equal(document.querySelector(".hooma-notification-card-actions")?.tagName ?? null, null);
  } finally {
    ui.dispose();
  }
});

test("a Whistle message opens the Whistle", async () => {
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const ui = await renderNotifications({
    items: [
      {
        id: "whistle-notice-1",
        type: "DIRECT_USER_WHISTLE",
        actorUserId: "peer-1",
        strikeNumber: null,
        expiresAt,
        createdAt: new Date().toISOString(),
        readAt: null,
        actionHref: null,
      },
    ],
    whistleAction: async () =>
      json({
        kind: "OPEN_WHISTLE",
        expiresAt,
        conversation: { kind: "USER_DIRECT", username: "peer-one" },
      }),
    whistleHistory: async () =>
      json({
        items: [
          {
            id: "w-1",
            authorUserId: "peer-1",
            body: "Still on for 7pm?",
            createdAt: new Date().toISOString(),
            expiresAt,
          },
        ],
        remainingToday: 10,
        resetsAt: expiresAt,
        nextCursor: null,
      }),
  });
  try {
    const trigger = await ui.view.findByRole("button", { name: /Notifications, 1 unread/i });
    ui.fireEvent.click(trigger);

    assert.equal(ui.view.queryByText("Open Whistle")?.textContent ?? null, null);
    ui.fireEvent.click(ui.view.getByText("New whistle"));

    await ui.waitFor(() =>
      assert.ok(ui.view.getByRole("dialog", { name: "Whistle conversation" })),
    );
    await ui.view.findByText("Still on for 7pm?");
    assert.deepEqual(ui.navigations, []);
  } finally {
    ui.dispose();
  }
});

test("recovery code still reveals only", async () => {
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const webUi = await renderNotifications({
    telegramRuntime: false,
    items: [
      {
        id: "recovery-web-1",
        type: "PASSWORD_RECOVERY",
        actorUserId: null,
        strikeNumber: null,
        expiresAt,
        createdAt: new Date().toISOString(),
        readAt: null,
        actionHref: null,
      },
    ],
  });
  try {
    const trigger = await webUi.view.findByRole("button", { name: /Notifications, 1 unread/i });
    webUi.fireEvent.click(trigger);

    webUi.fireEvent.click(webUi.view.getByText("Password recovery"));
    await webUi.view.findByText("Open HOOMA in Telegram to view this recovery code.");
    assert.deepEqual(webUi.navigations, []);
  } finally {
    webUi.dispose();
  }

  const tgUi = await renderNotifications({
    telegramRuntime: true,
    items: [
      {
        id: "recovery-tg-1",
        type: "PASSWORD_RECOVERY",
        actorUserId: null,
        strikeNumber: null,
        expiresAt,
        createdAt: new Date().toISOString(),
        readAt: null,
        actionHref: null,
      },
    ],
    recoveryCode: async () => json({ code: "482913", expiresAt }),
  });
  try {
    const trigger = await tgUi.view.findByRole("button", { name: /Notifications, 1 unread/i });
    tgUi.fireEvent.click(trigger);

    tgUi.fireEvent.click(tgUi.view.getByText("Password recovery"));
    await tgUi.view.findByText(/Recovery code: 482913/);
    assert.deepEqual(tgUi.navigations, []);
  } finally {
    tgUi.dispose();
  }
});

test("account change while a Whistle message is opening never opens the old account conversation", async () => {
  const dom = installDom();
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, writable: true, configurable: true });
  const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { UserNotificationControl } =
    await import("../apps/web/src/notifications/UserNotificationControl");
  const originalFetch = globalThis.fetch;
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  let resolveWhistleAction!: (response: Response) => void;

  try {
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      const account = new Headers(init?.headers).get("x-test-account");
      if ((init?.method ?? "GET") === "GET" && url.pathname === "/api/v1/notifications") {
        return json(
          account === "b"
            ? { unreadCount: 0, items: [] }
            : {
                unreadCount: 1,
                items: [
                  {
                    id: "whistle-old-account",
                    type: "DIRECT_USER_WHISTLE",
                    actorUserId: "peer-1",
                    strikeNumber: null,
                    expiresAt,
                    createdAt: new Date().toISOString(),
                    readAt: null,
                    actionHref: null,
                  },
                ],
              },
        );
      }
      if (url.pathname.endsWith("/whistle-action")) {
        return await new Promise<Response>((resolve) => {
          resolveWhistleAction = resolve;
        });
      }
      return json({ error: { message: `unexpected ${url.pathname}` } }, 500);
    };

    const tree = (account: string) =>
      React.createElement(
        HoomaFrontendProvider,
        {
          transport: {
            baseUrl: "http://api.test",
            headers: () => ({ "x-test-account": account }),
          },
        },
        React.createElement(UserNotificationControl, { enabled: true }),
      );

    const view = render(tree("a"));
    fireEvent.click(await view.findByRole("button", { name: /Notifications, 1 unread/i }));
    fireEvent.click(await view.findByRole("button", { name: "New whistle, unread" }));
    await waitFor(() => assert.ok(resolveWhistleAction));

    view.rerender(tree("b"));
    await view.findByRole("button", { name: /Notifications, 0 unread/i });

    await act(async () => {
      resolveWhistleAction(
        json({
          kind: "OPEN_WHISTLE",
          expiresAt,
          conversation: { kind: "USER_DIRECT", username: "old-peer" },
        }),
      );
    });

    assert.equal(view.queryByRole("dialog", { name: "Whistle conversation" }), null);
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
    dom.window.close();
  }
});
