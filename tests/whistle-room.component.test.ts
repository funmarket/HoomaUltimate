import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type { WhistleListItem } from "../packages/frontend/src/api";

function whistle(id: string, createdAt: string): WhistleListItem {
  return {
    id,
    authorUserId: `user-${id}`,
    body: `whistle-${id}`,
    createdAt,
    expiresAt: "2026-09-13T00:00:00.000Z",
    author: {
      presentation: {
        displayName: `User ${id}`,
        username: `user${id}`,
        photoUrl: null,
      },
    },
  };
}

test("WhistleRoom follows latest by default but never yanks a user out of history", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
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
  Object.defineProperty(globalThis, "getComputedStyle", {
    value: dom.window.getComputedStyle.bind(dom.window),
    configurable: true,
  });

  Object.defineProperty(dom.window.HTMLElement.prototype, "scrollHeight", {
    configurable: true,
    get() {
      return (this as HTMLElement).classList.contains("whistle-room") ? 600 : 0;
    },
  });
  Object.defineProperty(dom.window.HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get() {
      return (this as HTMLElement).classList.contains("whistle-room") ? 300 : 0;
    },
  });

  const scrollCalls: Array<{ top: number; behavior: ScrollBehavior | undefined }> = [];
  Object.defineProperty(dom.window.HTMLElement.prototype, "scrollTo", {
    configurable: true,
    value(this: HTMLElement, options: ScrollToOptions) {
      const top = Number(options.top ?? 0);
      this.scrollTop = Math.max(0, Math.min(top, this.scrollHeight - this.clientHeight));
      scrollCalls.push({ top, behavior: options.behavior });
    },
  });

  const React = await import("react");
  Object.defineProperty(globalThis, "React", {
    value: React,
    writable: true,
    configurable: true,
  });
  const { fireEvent, render, cleanup } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const { WhistleRoom } = await import("../packages/frontend/src/whistle/WhistleRoom");

  const first = whistle("1", "2026-09-12T10:00:00.000Z");
  first.author!.presentation!.photoUrl = "/api/public/v1/profiles/avatar/user-1/photo-1";
  const second = whistle("2", "2026-09-12T10:01:00.000Z");
  const third = whistle("3", "2026-09-12T10:02:00.000Z");
  const room = (items: WhistleListItem[]) =>
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(WhistleRoom, {
        items,
        emptyText: "No Whistles",
      }),
    );

  const view = render(room([first]));

  const avatar = view.container.querySelector(".whistle-message__avatar img")!;
  assert.equal(
    avatar.getAttribute("src"),
    "http://api.test/api/public/v1/profiles/avatar/user-1/photo-1",
  );
  fireEvent.error(avatar);
  assert.equal(view.container.querySelector(".whistle-message__avatar img"), null);
  assert.equal(view.container.querySelector(".whistle-message__avatar")?.textContent, "U1");

  const roomElement = view.getByRole("log") as HTMLDivElement;
  assert.equal(roomElement.scrollTop, 300);
  assert.deepEqual(scrollCalls.at(-1), { top: 600, behavior: "auto" });

  roomElement.scrollTop = 100;
  fireEvent.scroll(roomElement);
  const scrollCallsBeforeHistoryUpdate = scrollCalls.length;

  view.rerender(room([second, first]));

  assert.equal(roomElement.scrollTop, 100);
  assert.equal(scrollCalls.length, scrollCallsBeforeHistoryUpdate);
  assert.equal(
    roomElement.querySelector(".whistle-message:last-child .whistle-message__body")?.textContent,
    "whistle-2",
  );
  assert.ok(view.getByRole("button", { name: "↓ Latest" }));

  roomElement.scrollTop = 300;
  fireEvent.scroll(roomElement);
  assert.equal(view.queryByRole("button", { name: "↓ Latest" }), null);

  view.rerender(room([first, second, third]));

  assert.equal(roomElement.scrollTop, 300);
  assert.deepEqual(scrollCalls.at(-1), { top: 600, behavior: "smooth" });
  assert.equal(view.queryByRole("button", { name: "↓ Latest" }), null);

  const fourth = whistle("4", "2026-09-12T10:03:00.000Z");
  // Intermediate native smooth-scroll events must not cancel following a stream of new messages.
  roomElement.scrollTop = 185;
  fireEvent.scroll(roomElement);
  const beforeFourth = scrollCalls.length;
  view.rerender(room([first, second, third, fourth]));
  assert.equal(scrollCalls.length, beforeFourth + 1);
  assert.equal(scrollCalls.at(-1)?.behavior, "smooth");

  fireEvent.wheel(roomElement, { deltaY: -100 });
  roomElement.scrollTop = 100;
  fireEvent.scroll(roomElement);
  const beforeFifth = scrollCalls.length;
  const fifth = whistle("5", "2026-09-12T10:04:00.000Z");
  view.rerender(room([first, second, third, fourth, fifth]));
  assert.equal(scrollCalls.length, beforeFifth);
  assert.ok(view.getByRole("button", { name: "↓ Latest" }));

  Object.defineProperty(dom.window, "matchMedia", {
    configurable: true,
    value: () => ({ matches: true }),
  });
  fireEvent.click(view.getByRole("button", { name: "↓ Latest" }));
  assert.equal(scrollCalls.at(-1)?.behavior, "instant");
  assert.equal(roomElement.scrollTop, 300);

  cleanup();
  dom.window.close();
});
