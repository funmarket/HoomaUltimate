import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("the owner's own player card offers Update and Remove, other cards keep Invite or Offer a spot", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, fireEvent, render } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PlayPlayerCard } = await import("../packages/frontend/src/events/PlayPlayerCard.tsx");
    const listing = (id: string, lookingFor: "GAME" | "TEAM") => ({
      id,
      lookingFor,
      updatedAt: "2030-01-01T00:00:00.000Z",
      attendance: { recorded: 0, attended: 0, rate: null },
      pitchYellowCard: false,
      presentation: { username: `u${id}`, displayName: `Player ${id}`, photoUrl: null, bio: null },
    });
    let updated = 0;
    let removed = 0;
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PlayPlayerCard, {
          listing: listing("1", "GAME"),
          ownership: {
            busy: false,
            onUpdate: () => (updated += 1),
            onRemove: () => (removed += 1),
          },
        }),
        React.createElement(PlayPlayerCard, { listing: listing("2", "GAME") }),
        React.createElement(PlayPlayerCard, { listing: listing("3", "TEAM") }),
      ),
    );
    const cards = [...view.container.querySelectorAll("article")];
    const labels = (card: Element) =>
      [...card.querySelectorAll("button")].map((b) => b.textContent);
    assert.deepEqual(labels(cards[0]!), ["Update", "Remove"]);
    assert.deepEqual(labels(cards[1]!), ["Invite"]);
    assert.deepEqual(labels(cards[2]!), ["Offer a spot"]);
    const own = [...cards[0]!.querySelectorAll("button")];
    fireEvent.click(own[0]!);
    fireEvent.click(own[1]!);
    assert.equal(updated, 1);
    assert.equal(removed, 1);
    cleanup();
  } finally {
    for (const [key, d] of previous) {
      if (d) Object.defineProperty(globalThis, key, d);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
});
